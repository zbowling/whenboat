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
    /** The light at each height of the sun, lowest first ([BayLight]). */
    val light: List<BayLight.Step> = emptyList(),
    /** The paints that shine after dark. */
    val glow: List<Glow> = emptyList(),
    /** The kinds of lamp, and where each model has them: x, y and z of each in turn. */
    val lamps: Map<String, Lamp> = emptyMap(),
    val lit: Map<String, Map<String, List<Double>>> = emptyMap(),
    /** The scanned city, and the parts its blocks cut the land into. Without it the land's file is one glTF model. */
    val city: BayCity? = null,
) : ContentPack {
    @Serializable
    data class Glow(
        val paint: String,
        val kind: Int,
    )

    @Serializable
    data class Lamp(
        val color: String,
        val size: Double,
        val power: Double,
    ) {
        val valid get() = BayLight.color(color) != null && size > 0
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
                places.all { it.valid } &&
                light.all { it.valid } &&
                light.zipWithNext().all { (a, b) -> a.sun < b.sun } &&
                glow.all { BayLight.color(it.paint) != null } &&
                lamps.values.all { it.valid } &&
                lit.values.all { model -> model.values.all { it.size % XYZ == 0 } } &&
                city?.valid(files) != false

    /** A model's lamps, eight numbers each: its place, its color as shown, its power and its size, in the model's own metres. */
    fun lights(model: String): FloatArray {
        // The land's and the bridge's are in thousandths of the table's metres.
        val by = if (model == land || model.startsWith(BayCity.BRIDGE)) MILLI else 1.0
        return lit[model]
            .orEmpty()
            .toSortedMap()
            .flatMap { (kind, at) ->
                val lamp = lamps[kind] ?: return@flatMap emptyList()
                val c = BayLight.shown(lamp.color) ?: return@flatMap emptyList()
                at.chunked(XYZ).flatMap { spot -> spot.map { it * by } + listOf(c.x, c.y, c.z, lamp.power, lamp.size * by) }
            }.map { it.toFloat() }
            .toFloatArray()
    }

    /** The model that draws a boat. */
    fun model(name: String): String = boats[name.trim().lowercase().removePrefix("mv ")]?.takeIf { it in files } ?: FALLBACK

    /** How large a boat is drawn, in table millimetres. */
    fun hull(name: String): BayHull =
        hulls[model(name)]?.let { BayHull(it.metres / TABLE_MM * BayBerths.SCALE, it.beam) } ?: BayBerths.USUAL

    companion object {
        /** The metres in one of the table's millimetres. */
        private const val TABLE_MM = 36
        const val FORMAT = 2

        /** Draws a boat that has no model of its own. */
        const val FALLBACK = "ferry"

        /** The ring around the picked boat. */
        const val RING = "selection"
        private const val XYZ = 3
        private const val MILLI = 0.001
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
