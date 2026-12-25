package dev.whenboat.app.ui.bay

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
    /** The higher of two replaces the other. */
    val revision: Int,
    /** The file with the land and the layers on it. */
    val land: String,
    val files: Map<String, ModelFile>,
    /** The zoom each of the land's layers appears at; one not listed is always drawn. */
    val layers: Map<String, Double> = emptyMap(),
    /** A boat's name, lowercase and without `mv`, to its model. */
    val boats: Map<String, String> = emptyMap(),
    val docks: List<BayFloat> = emptyList(),
    /** How a boat lies at each terminal, in degrees from north. */
    val headings: Map<String, Double> = emptyMap(),
    val places: List<Place> = emptyList(),
) {
    /** One model file, by the hash and size of its bytes. */
    @Serializable
    data class ModelFile(
        val sha256: String,
        val bytes: Int,
    ) {
        val valid get() = HASH.matches(sha256) && bytes in 1..MAX_FILE_BYTES
    }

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

    private val valid
        get() =
            revision > 0 &&
                files.all { (name, file) -> NAME.matches(name) && file.valid } &&
                files.keys.containsAll(listOf(land, FALLBACK, RING)) &&
                land !in listOf(FALLBACK, RING) &&
                boats.values.none { it.isEmpty() || it == land || it == RING } &&
                docks.all { it.valid } &&
                places.all { it.valid }

    /** The model that draws a boat. */
    fun model(name: String): String = boats[name.trim().lowercase().removePrefix("mv ")]?.takeIf { it in files } ?: FALLBACK

    /** The files to fetch, by hash: the ones not [held]. */
    fun needed(held: Set<String>): List<ModelFile> = files.values.distinctBy { it.sha256 }.filter { it.sha256 !in held }

    companion object {
        const val FORMAT = 1

        /** Draws a boat that has no model of its own. */
        const val FALLBACK = "ferry"

        /** The ring around the picked boat. */
        const val RING = "selection"
        private const val MAX_FILE_BYTES = 32 * 1024 * 1024
        private const val MAX_LAT = 90
        private const val MAX_LON = 180
        private val HASH = Regex("[0-9a-f]{64}")
        private val NAME = Regex("[a-z0-9][a-z0-9-]*")

        fun onEarth(
            lat: Double,
            lon: Double,
        ) = abs(lat) <= MAX_LAT && abs(lon) <= MAX_LON

        /** Whether a pack with this revision replaces the [current] one. */
        fun isNewer(
            offered: Int,
            current: Int,
        ) = offered > current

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
