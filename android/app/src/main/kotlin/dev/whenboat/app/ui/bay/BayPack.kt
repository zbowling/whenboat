package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.ContentPack
import dev.whenboat.app.data.PackFile
import dev.whenboat.app.data.StoreJson
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.math.abs

/**
 * The index of the 3D Bay's models and of the tables that match them (docs/domain/content-packs.md;
 * service/fixtures/content/bay.json). The copy in the app and a downloaded one are read the same way.
 * `BayPack` on Apple and service/src/lib/content/bay.ts have the same rules.
 */
@Serializable
internal data class BayPack(
    override val revision: Int,
    /** The file with the land and the layers on it. */
    val land: String,
    override val files: Map<String, PackFile>,
    /** The zoom each of the land's layers appears at; one not listed is always drawn. */
    val layers: Map<String, Double> = emptyMap(),
    /** A boat's name, lowercase and without `mv`, to its model. */
    val boats: Map<String, String> = emptyMap(),
    /** Each boat model's real size. */
    val hulls: Map<String, Hull> = emptyMap(),
    val docks: List<BayFloat> = emptyList(),
    /** How a boat lies at each terminal, in degrees from north. */
    val headings: Map<String, Double> = emptyMap(),
    val places: List<Place> = emptyList(),
) : ContentPack {
    /** A named dock with no terminal. */
    @Serializable
    data class Place(
        val id: String,
        val name: String,
        val lat: Double,
        val lon: Double,
    ) {
        val valid get() = id.isNotEmpty() && name.isNotEmpty() && onEarth(lat, lon)
    }

    /** A boat's length in metres, and its [beam]'s share of that. */
    @Serializable
    data class Hull(
        val metres: Double,
        val beam: Double,
    )

    private val valid
        get() =
            revision > 0 &&
                PackFile.valid(files) &&
                files.keys.containsAll(listOf(land, FALLBACK, RING)) &&
                land !in listOf(FALLBACK, RING) &&
                boats.values.none { it.isEmpty() || it == land || it == RING } &&
                hulls.values.all { it.metres > 0 && it.beam > 0 } &&
                docks.all { it.valid } &&
                places.all { it.valid }

    /** The model that draws a boat. */
    fun model(name: String): String = boats[name.trim().lowercase().removePrefix("mv ")]?.takeIf { it in files } ?: FALLBACK

    /** How large a boat is drawn, in table millimetres. */
    fun hull(name: String): BayHull =
        hulls[model(name)]?.let { BayHull(it.metres / TABLE_MM * BayBerths.SCALE, it.beam) } ?: BayBerths.USUAL

    companion object {
        /** The metres in one of the table's millimetres. */
        private const val TABLE_MM = 36
        const val FORMAT = 1

        /** Draws a boat that has no model of its own. */
        const val FALLBACK = "ferry"

        /** The ring around the picked boat. */
        const val RING = "selection"
        private const val MAX_LAT = 90
        private const val MAX_LON = 180

        fun onEarth(
            lat: Double,
            lon: Double,
        ) = abs(lat) <= MAX_LAT && abs(lon) <= MAX_LON

        /**
         * The pack an index describes, or null when any of it is wrong. Fields it doesn't know are ignored.
         *
         * Flow: docs/flows/live-boats.md#use-the-newest-3d-models
         */
        fun read(text: String): BayPack? =
            runCatching {
                val index = StoreJson.parseToJsonElement(text).jsonObject
                // The decoder would also take a number in quotes.
                val numbers = listOf("format", "revision").map { index.getValue(it).jsonPrimitive }
                require(numbers.none { it.isString } && numbers.first().intOrNull == FORMAT)
                StoreJson.decodeFromJsonElement<BayPack>(index)
            }.getOrNull()?.takeIf { it.valid }
    }
}
