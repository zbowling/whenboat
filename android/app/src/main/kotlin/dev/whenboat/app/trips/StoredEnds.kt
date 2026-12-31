// TripEnds as the device file has it. Each part is read on its own: a file
// from before this existed, or a damaged part, reads as nothing set, and the
// trip memory beside it is kept. Rules: docs/design/arrive-by.md.
package dev.whenboat.app.trips

import dev.whenboat.app.data.StoreJson
import dev.whenboat.core.engine.GettingThere
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import java.time.Instant

/** One end's choice: [kind] is `none`, `place`, `minutes`, `usual` or `terminal`. */
@Serializable
internal data class StoredEnd(
    val kind: String,
    val place: String? = null,
    val mode: String? = null,
    val minutes: Int? = null,
)

@Serializable
internal data class StoredArriveTime(
    val at: Long,
    val setAt: Long,
    val from: String,
    val to: String,
)

private const val PLACE = "place"
private const val NONE = "none"
private const val MINUTES = "minutes"
private const val USUAL = "usual"
private const val TERMINAL = "terminal"

private fun PlaceChoice.stored() = StoredEnd(PLACE, place, mode.wire, minutes)

private fun StoredEnd.choice(): PlaceChoice? {
    val way = GettingThere.entries.firstOrNull { it.wire == mode }
    return if (place == null || way == null) null else PlaceChoice(place, way, minutes)
}

private fun FromChoice.stored() =
    when (this) {
        FromChoice.None -> StoredEnd(NONE)
        is FromChoice.Place -> choice.stored()
    }

private fun StoredEnd.from(): FromChoice? =
    when (kind) {
        NONE -> FromChoice.None
        PLACE -> choice()?.let { FromChoice.Place(it) }
        else -> null
    }

private fun ToChoice.stored() =
    when (this) {
        is ToChoice.Place -> choice.stored()
        is ToChoice.Minutes -> StoredEnd(MINUTES, minutes = minutes)
        ToChoice.Usual -> StoredEnd(USUAL)
        ToChoice.Terminal -> StoredEnd(TERMINAL)
    }

private fun StoredEnd.to(): ToChoice? =
    when (kind) {
        PLACE -> choice()?.let { ToChoice.Place(it) }
        MINUTES -> minutes?.let { ToChoice.Minutes(it) }
        USUAL -> ToChoice.Usual
        TERMINAL -> ToChoice.Terminal
        else -> null
    }

private val PLACES = ListSerializer(SavedPlace.serializer())
private val ENDS = MapSerializer(String.serializer(), StoredEnd.serializer())
private val OWN = MapSerializer(String.serializer(), Int.serializer())

/** Null with nothing set. */
internal fun TripEnds.stored(): JsonElement? {
    if (this == TripEnds()) return null
    val parts = mutableMapOf<String, JsonElement>()

    fun <T> put(
        name: String,
        serializer: KSerializer<T>,
        value: T,
    ) {
        parts[name] = StoreJson.encodeToJsonElement(serializer, value)
    }
    put("places", PLACES, places)
    put("from", ENDS, from.mapValues { it.value.stored() })
    put("to", ENDS, to.mapValues { it.value.stored() })
    put("minutes", OWN, minutes)
    time?.let {
        put(
            "time",
            StoredArriveTime.serializer(),
            StoredArriveTime(it.at.toEpochMilli(), it.setAt.toEpochMilli(), it.from, it.to),
        )
    }
    return JsonObject(parts)
}

internal fun JsonElement?.ends(): TripEnds {
    val parts = this as? JsonObject ?: return TripEnds()

    fun <T> part(
        name: String,
        serializer: KSerializer<T>,
    ): T? = parts[name]?.let { runCatching { StoreJson.decodeFromJsonElement(serializer, it) }.getOrNull() }
    return TripEnds(
        places = part("places", PLACES).orEmpty().take(TripEnds.MAX_PLACES),
        from = part("from", ENDS).orEmpty().mapNotNull { (id, end) -> end.from()?.let { id to it } }.toMap(),
        to = part("to", ENDS).orEmpty().mapNotNull { (id, end) -> end.to()?.let { id to it } }.toMap(),
        minutes = part("minutes", OWN).orEmpty(),
        time =
            part("time", StoredArriveTime.serializer())
                ?.let { ArriveTime(Instant.ofEpochMilli(it.at), Instant.ofEpochMilli(it.setAt), it.from, it.to) },
    )
}
