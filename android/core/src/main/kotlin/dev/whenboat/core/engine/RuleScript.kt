// Rules that came as a script in the app pack (docs/domain/content-packs.md#the-rules).
package dev.whenboat.core.engine

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.put
import java.time.Instant

/**
 * A rule takes one JSON object and gives one back: the script has no clock, no network and no storage. Null means it
 * gave no answer the app can use, and the built-in rule decides. `RuleScript` on Apple does the same.
 */
interface RuleScript {
    /** The answer of [rule] to [facts] as JSON; null when it fails or takes too long. */
    suspend fun answer(
        rule: String,
        facts: JsonObject,
    ): String?
}

/** The code that has [script] answer as JSON. */
fun ruleCall(
    script: String,
    rule: String,
    facts: JsonObject,
) = "$script\n;JSON.stringify(rules.$rule($facts))"

private val json = Json { encodeDefaults = true }

/** [tripCheckRule] as the script has it. */
suspend fun RuleScript.tripCheck(
    trip: TripCheckInput,
    now: Instant,
    lang: String,
): TripCheckRuling? = answer("tripCheck", trip.facts(now))?.let { tripCheckRuling(it, lang) }

private fun TripCheckInput.facts(now: Instant) =
    buildJsonObject {
        put("now", now.toEpochMilli())
        put("scheduled", scheduled.toEpochMilli())
        put("departure", departure.toEpochMilli())
        put("cancelled", cancelled)
        put("stopped", stopped?.wire)
        put("timeZone", timeZone)
        parking?.let { lot ->
            put(
                "parking",
                buildJsonObject {
                    put("doc", json.encodeToJsonElement(lot.doc))
                    put("terminal", lot.terminal)
                    put("at", lot.at.toEpochMilli())
                    put("fetchedAt", lot.fetchedAt.toEpochMilli())
                },
            )
        }
    }

/** The latest a script may ask, in minutes after the departure. */
private const val MAX_AFTER_MINUTES = 60

/** No body, or a string the app can fill. */
private fun bodyFits(
    body: JsonElement?,
    lang: String,
): Boolean = body == null || body == JsonNull || (body as? JsonPrimitive)?.takeIf { it.isString }?.let { fits(it.content, lang) } == true

/** The decision in a script's answer; null when the app can't use it (service/fixtures/content/rules.json). */
fun tripCheckRuling(
    answer: String,
    lang: String,
): TripCheckRuling? {
    val said = runCatching { json.parseToJsonElement(answer) }.getOrNull() as? JsonObject ?: return null

    fun value(name: String) = said[name] as? JsonPrimitive

    fun text(name: String) = value(name)?.takeIf { it.isString }?.content
    val ask = value("ask")?.takeUnless { it.isString }?.booleanOrNull
    val minutes = value("afterMinutes")?.takeUnless { it.isString }?.intOrNull
    val title = text("title")
    val body = text("body")
    return when {
        ask == false -> TripCheckRuling.Nothing
        ask == null || minutes == null || minutes !in 0..MAX_AFTER_MINUTES -> null
        title == null || !fits(title, lang, setOf("ferry")) -> null
        !bodyFits(said["body"], lang) -> null
        else -> TripCheckRuling.Ask(minutes, title, body)
    }
}
