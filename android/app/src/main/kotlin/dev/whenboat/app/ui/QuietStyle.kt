// The basemap's style in quiet colors for the terminal picker's map: land and
// water, with no names of its own until the streets show
// (docs/flows/terminal-picker.md). As web/src/lib/client/terminal-map.ts.
package dev.whenboat.app.ui

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** From this zoom the streets have names. */
private const val STREET_NAMES_ZOOM = 13.0

private val HIDDEN = Regex("^(boundaries|water_|buildings)")
private val GREEN = Regex("park|green|landcover|zoo|beach")

/** What the map has a color for. */
private enum class Ground { Water, Land, Green, Block, Road, RoadEdge, Name }

private fun quiet(vararg colors: String) = Ground.entries.zip(colors).toMap()

private val LIGHT = quiet("#c9def7", "#f6f8fb", "#dcebdf", "#e9edf3", "#ffffff", "#dfe5ee", "#5b6b82")
private val DARK = quiet("#0c2746", "#1a2c42", "#1b3a3c", "#203349", "#33475f", "#1a2c42", "#93a6c0")

private fun JsonObject.painted(vararg colors: Pair<String, String>) =
    JsonObject(
        this + ("paint" to JsonObject((this["paint"] as? JsonObject).orEmpty() + colors.associate { (k, v) -> k to JsonPrimitive(v) })),
    )

private fun quietLayer(
    layer: JsonObject,
    c: Map<Ground, String>,
): JsonElement? {
    val id = layer["id"]?.jsonPrimitive?.contentOrNull.orEmpty()
    if (HIDDEN.containsMatchIn(id)) return null
    return when (layer["type"]?.jsonPrimitive?.contentOrNull) {
        "background" -> {
            layer.painted("background-color" to c.getValue(Ground.Water))
        }

        "line" -> {
            layer.painted("line-color" to if ("casing" in id) c.getValue(Ground.RoadEdge) else c.getValue(Ground.Road))
        }

        "symbol" -> {
            val from = maxOf(layer["minzoom"]?.jsonPrimitive?.doubleOrNull ?: 0.0, STREET_NAMES_ZOOM)
            JsonObject(
                layer.painted("text-color" to c.getValue(Ground.Name), "text-halo-color" to c.getValue(Ground.Land)) +
                    ("minzoom" to JsonPrimitive(from)),
            )
        }

        "fill" -> {
            val color =
                when {
                    id == "water" -> c.getValue(Ground.Water)
                    id == "earth" -> c.getValue(Ground.Land)
                    GREEN.containsMatchIn(id) -> c.getValue(Ground.Green)
                    else -> c.getValue(Ground.Block)
                }
            layer.painted("fill-color" to color)
        }

        else -> {
            layer
        }
    }
}

/** The water alone, before the land has loaded. */
internal fun waterColor(dark: Boolean): String = (if (dark) DARK else LIGHT).getValue(Ground.Water)

/** [style] with the quiet colors; null when it isn't a style. */
internal fun quietStyle(
    style: String,
    dark: Boolean,
): String? =
    runCatching {
        val json = Json.parseToJsonElement(style).jsonObject
        val layers = json.getValue("layers").jsonArray.mapNotNull { quietLayer(it.jsonObject, if (dark) DARK else LIGHT) }
        JsonObject(json + ("layers" to JsonArray(layers))).toString()
    }.getOrNull()
