package dev.whenboat.app.data

import dev.whenboat.app.here.parseTravelTable
import dev.whenboat.core.engine.ConnectionKind
import dev.whenboat.core.engine.ConnectionPair
import dev.whenboat.core.engine.ConnectionRule
import dev.whenboat.core.model.TravelTable
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File

/**
 * The index of what the apps know of a region besides its timetable (docs/domain/content-packs.md;
 * service/fixtures/content/region.json). The copy in the app and a downloaded one are read the same way.
 * `RegionPack` on Apple and service/src/lib/content/region.ts have the same rules.
 */
data class RegionPack(
    override val revision: Int,
    private val region: String,
    override val files: Map<String, PackFile>,
    private val connections: List<ConnectionRule>,
) : ContentPack {
    /**
     * Which shuttles meet a ferry (docs/domain/connections.md); none for a board of another region, whose
     * terminal ids are its own.
     */
    fun connections(region: String): List<ConnectionRule> = if (region == this.region) connections else emptyList()

    @Serializable
    private data class Index(
        val revision: Int,
        val region: String,
        val files: Map<String, PackFile>,
        val connections: List<Rule> = emptyList(),
    ) {
        val valid
            get() = revision > 0 && PackFile.valid(files) && TRAVEL in files && connections.all { it.valid }
    }

    @Serializable
    private data class Rule(
        val kind: String,
        val shown: ConnectionPair,
        val hub: String,
        val ferryTerminals: List<String>,
        val transferMinutes: Int,
        val maxWaitMinutes: Int,
    ) {
        val valid
            get() =
                (listOf(kind, shown.from, shown.to, hub) + ferryTerminals).none { it.isEmpty() } &&
                    ferryTerminals.isNotEmpty() &&
                    transferMinutes in 1..maxWaitMinutes &&
                    maxWaitMinutes <= MAX_WAIT_MINUTES

        /** The rule, or null for a kind this build doesn't know. */
        val known
            get() =
                when (kind) {
                    "toFerry" -> ConnectionKind.ToFerry
                    "fromFerry" -> ConnectionKind.FromFerry
                    else -> null
                }?.let { ConnectionRule(it, shown, hub, ferryTerminals, transferMinutes, maxWaitMinutes) }
    }

    companion object {
        const val FORMAT = 1

        /** The travel table's JSON, in every pack. */
        const val TRAVEL = "travel"
        private const val MAX_WAIT_MINUTES = 180

        /**
         * The pack an index describes, or null when any of it is wrong. Fields it doesn't know are ignored, and
         * connections of a kind it doesn't know are left out.
         *
         * Flow: docs/flows/timetable-data.md#use-the-newest-region-pack
         */
        fun read(
            text: String,
            region: String,
        ): RegionPack? =
            runCatching {
                val json = StoreJson.parseToJsonElement(text).jsonObject
                // The decoder would also take a number in quotes.
                val numbers = listOf("format", "revision").map { json.getValue(it).jsonPrimitive }
                require(numbers.none { it.isString } && numbers.first().intOrNull == FORMAT)
                StoreJson.decodeFromJsonElement<Index>(json)
            }.getOrNull()
                ?.takeIf { it.valid && it.region == region }
                ?.let { RegionPack(it.revision, region, it.files, it.connections.mapNotNull(Rule::known)) }
    }
}

/** The region pack in use. It stays the same until the app starts again. */
class RegionContent internal constructor(
    val pack: RegionPack,
    private val store: RegionStore,
) {
    /** The travel table, read now and not kept. */
    fun travel(): TravelTable? = store.travel(pack)
}

/** The region pack on the device ([ContentStore]). */
class RegionStore(
    private val region: String,
    /** A file of the app's assets by path: `content/sfbay.json` or `travel/sfbay-travel.deflate`. */
    asset: (String) -> ByteArray?,
    /** The folder downloads are kept in. */
    saved: File,
) {
    private val index = "$region.json"
    private val store =
        ContentStore(
            index = index,
            address = "regions/$region/${RegionPack.FORMAT}.json",
            read = { RegionPack.read(it, region) },
            bundled = { name ->
                if (name == index) asset("content/$index") else asset("$name/$region-$name.deflate")?.let { inflate(it) }
            },
            saved = saved,
        )

    /**
     * The newer of the two copies that is whole; null when even the app's can't be read.
     *
     * Flow: docs/flows/timetable-data.md#use-the-newest-region-pack
     */
    fun load(): RegionContent? =
        store.load { pack, bytes -> if (pack.files.values.all { bytes(it) != null }) RegionContent(pack, this) else null }

    /**
     * Downloads the published pack when it is newer than [current], for the next start. [fetch] gives the body
     * of a 200, or null. Returns whether it did.
     *
     * Flow: docs/flows/timetable-data.md#check-for-a-newer-region-pack
     */
    suspend fun update(
        current: RegionPack,
        fetch: suspend (String) -> ByteArray?,
    ): Boolean = store.update(current, fetch) { pack, bytes -> table(pack, bytes) != null }

    internal fun travel(pack: RegionPack): TravelTable? = store.reopen(pack, ::table)

    /** The pack's travel table, unless it is another region's, a made-up one or of a format this build can't read. */
    private fun table(
        pack: RegionPack,
        bytes: (PackFile) -> ByteArray?,
    ): TravelTable? =
        bytes(pack.files.getValue(RegionPack.TRAVEL))
            ?.let { parseTravelTable(it.decodeToString()) }
            ?.takeIf { it.region == region && !it.synthetic }
}
