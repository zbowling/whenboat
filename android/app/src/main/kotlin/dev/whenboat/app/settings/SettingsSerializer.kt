// Settings persistence with explicit schema versions.
//
// v1 was the first shape this app wrote: a single optional `commute`, a
// nullable `use24Hour` flag and `shareRouteCounts`. v2 holds many commutes
// with a default, a three-way clock preference and reminder prefs. v3 adds
// `minutesToTerminal` (Woodstock's time to each dock), empty for every earlier
// file. v4 (current) makes route counts opt-in: `telemetryEnabled` defaults
// off, and every earlier file's value (on unless the rider turned it off,
// when sharing was opt-out) becomes off, so nobody is opted in by an old
// default or a restored backup. v5 adds location: the `Estimate from my
// location` switch (off for every earlier file), the browsing mode (walk) and
// the browsing parking minutes (unset); never a position. v6 adds the `Wave
// motion` switch, on (the default) for every earlier file. v7 is the commute
// model (docs/domain/commute-model.md section 8): `tripFromCommutes` turns the
// commutes, browse settings and dock times into the pace, the buffer, typed
// times, a seed and seeded trips; the old keys stay as they were for one
// release, so an older build still reads its own settings. v8
// (decision 2026-12-08, "reset 0 to 5 for beta 3 users"): a v7 file's
// `bufferMinutes` of 0, almost always v7's untouched default, becomes the
// variant's default (WhenBoat 5, Woodstock 2) once; the version written with
// it in the same file is the marker, so a 0 chosen later is kept. A file
// migrating from commutes (v6 and earlier) skips it: its buffer already
// follows today's rule, where a 0 is a margin the rider chose. v9 (owner
// decision 2026-12-08, 1.1): `Walk or drive` is gone, so a stored
// `gettingThere` of `auto` becomes `walk` once; every other value is kept,
// and the engine reads any value it doesn't know as walk. v10 (owner decision
// 2026-12-08, "Yes, per terminal"): that step is replaced before release (v9
// was never shipped): a stored `auto` becomes per-terminal choices once, the
// default walk and Drive at every `drove` terminal, and the trip memory's
// drives are applied by the app (`pendingGettingThereMigration`).
// Each step upgrades one version; add a new step for every schema change and
// a case to SettingsMigrationTest.
package dev.whenboat.app.settings

import androidx.datastore.core.CorruptionException
import androidx.datastore.core.Serializer
import dev.whenboat.app.Variant
import dev.whenboat.app.data.StoreJson
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.InputStream
import java.io.OutputStream

object SettingsMigrations {
    private val steps: Map<Int, (JsonObject) -> JsonObject> =
        mapOf(
            1 to ::v1ToV2,
            2 to ::v2ToV3,
            V3 to ::v3ToV4,
            V4 to ::v4ToV5,
            V5 to ::v5ToV6,
            V6 to ::v6ToV7,
            V7 to { v7ToV8(it) },
            V8 to ::toV10,
            V9 to ::toV10,
        )

    fun migrate(raw: JsonObject): JsonObject {
        var obj = raw
        var version = obj["schemaVersion"]?.jsonPrimitive?.intOrNull ?: 1
        while (version < SETTINGS_SCHEMA_VERSION) {
            val step = steps[version] ?: error("no settings migration from v$version")
            obj = step(obj)
            version = obj["schemaVersion"]!!.jsonPrimitive.intOrNull!!
        }
        // Newer than this build (a downgrade): read what we understand.
        return obj
    }

    private fun v1ToV2(v1: JsonObject): JsonObject =
        buildJsonObject {
            val commute = v1["commute"]?.takeUnless { it is JsonNull }?.jsonObject
            put("schemaVersion", JsonPrimitive(2))
            put("commutes", buildJsonArray { if (commute != null) add(commute) })
            put("defaultCommuteId", commute?.get("id") ?: JsonNull)
            val clock =
                when (v1["use24Hour"]?.jsonPrimitive?.booleanOrNull) {
                    true -> "h24"
                    false -> "h12"
                    null -> "system"
                }
            put("clock", JsonPrimitive(clock))
            put("telemetryEnabled", JsonPrimitive(v1["shareRouteCounts"]?.jsonPrimitive?.booleanOrNull ?: true))
            v1["browse"]?.let { put("browse", it) }
        }

    /** v3 adds the rider's minutes to each terminal; nobody had set any before. */
    private fun v2ToV3(v2: JsonObject): JsonObject =
        JsonObject(v2 + mapOf("schemaVersion" to JsonPrimitive(V3), "minutesToTerminal" to JsonObject(emptyMap())))

    /**
     * v4: route counts are opt-in. Before, they were on unless the rider
     * turned them off, so no stored "on" was ever a choice to share.
     */
    private fun v3ToV4(v3: JsonObject): JsonObject =
        JsonObject(v3 + mapOf("schemaVersion" to JsonPrimitive(V4), "telemetryEnabled" to JsonPrimitive(false)))

    /**
     * v5: the location switch, off, and the browsing mode and parking minutes,
     * at their defaults (walk, unset). Nobody is opted in by an upgrade or a
     * restored backup from before.
     */
    private fun v4ToV5(v4: JsonObject): JsonObject {
        val browse = v4["browse"]?.takeUnless { it is JsonNull }?.jsonObject ?: JsonObject(emptyMap())
        return JsonObject(
            v4 +
                mapOf(
                    "schemaVersion" to JsonPrimitive(V5),
                    "estimateFromLocation" to JsonPrimitive(false),
                    "browse" to JsonObject(browse + mapOf("mode" to JsonPrimitive("walk"), "parkingMinutes" to JsonNull)),
                ),
        )
    }

    /** v6: the `Wave motion` switch, on, as for a new install. */
    private fun v5ToV6(v5: JsonObject): JsonObject =
        JsonObject(v5 + mapOf("schemaVersion" to JsonPrimitive(V6), "waveMotion" to JsonPrimitive(true)))

    /**
     * v7: the commute model. The typed model reads the v6 object (its keys
     * are unchanged), [tripFromCommutes] works out the new keys, and they are
     * added beside the old ones: nothing is removed, so a downgrade keeps
     * working and upgrading again migrates again from the same content.
     * Written as v8: the buffer follows today's rule, so [v7ToV8] doesn't apply.
     */
    private fun v6ToV7(v6: JsonObject): JsonObject {
        val legacy = StoreJson.decodeFromJsonElement(AppSettings.serializer(), v6)
        val migrated = StoreJson.encodeToJsonElement(AppSettings.serializer(), tripFromCommutes(legacy)).jsonObject
        return JsonObject(v6 + migrated.filterKeys { it in TRIP_KEYS } + mapOf("schemaVersion" to JsonPrimitive(V8)))
    }

    /**
     * v8: v7 started `Arrive early` at 0, so a stored 0 becomes [variant]'s
     * default (WhenBoat 5, Woodstock 2) once. Any other value is kept.
     */
    internal fun v7ToV8(
        v7: JsonObject,
        variant: Variant = Variant.current,
    ): JsonObject {
        val zero = (v7["bufferMinutes"] as? JsonPrimitive)?.takeUnless { it.isString }?.intOrNull == 0
        val buffer = if (zero) mapOf("bufferMinutes" to JsonPrimitive(variant.bufferDefaultMinutes)) else emptyMap()
        return JsonObject(v7 + buffer + mapOf("schemaVersion" to JsonPrimitive(V8)))
    }

    /**
     * v10 (1.1: `Walk or drive` is gone, and the way of getting there is
     * remembered per terminal): a stored `auto` becomes the default walk,
     * with Drive at every terminal a migrated drive leg left from (`drove`);
     * the trip memory's drives are the app's to add once
     * (`pendingGettingThereMigration`). Every other value is the default as it
     * was, and `gettingThereAsked` stays. v8 and v9 both run it: v9 (the
     * walk-only step) was never released, and a file of it holds no `auto`.
     */
    internal fun toV10(old: JsonObject): JsonObject {
        val version = mapOf("schemaVersion" to JsonPrimitive(V10))
        val auto = (old["gettingThere"] as? JsonPrimitive)?.takeIf { it.isString }?.content == "auto"
        if (!auto) return JsonObject(old + version)
        val terminals =
            (old["terminals"] as? JsonObject).orEmpty().mapValues { (_, t) ->
                val o = t as? JsonObject ?: return@mapValues t
                val drove = (o["drove"] as? JsonPrimitive)?.booleanOrNull == true
                if (drove && o["gettingThere"] == null) JsonObject(o + mapOf("gettingThere" to JsonPrimitive("drive"))) else o
            }
        return JsonObject(
            old + version +
                mapOf(
                    "gettingThere" to JsonPrimitive("walk"),
                    "terminals" to JsonObject(terminals),
                    "pendingGettingThereMigration" to JsonPrimitive(true),
                ),
        )
    }

    private val TRIP_KEYS =
        setOf(
            "tripModel",
            "useLocation",
            "pace",
            "bufferMinutes",
            "gettingThere",
            "gettingThereAsked",
            "terminals",
            "carriedMinutes",
            "seed",
            "carryOver",
        )

    private const val V3 = 3
    private const val V4 = 4
    private const val V5 = 5
    private const val V6 = 6
    private const val V7 = 7
    private const val V8 = 8
    private const val V9 = 9
    private const val V10 = 10
}

object SettingsSerializer : Serializer<AppSettings> {
    override val defaultValue = AppSettings.fresh()

    override suspend fun readFrom(input: InputStream): AppSettings {
        val text = input.readBytes().decodeToString()
        if (text.isBlank()) return defaultValue
        return try {
            val raw: JsonElement = StoreJson.parseToJsonElement(text)
            StoreJson.decodeFromJsonElement(AppSettings.serializer(), withBufferDefault(SettingsMigrations.migrate(raw.jsonObject)))
        } catch (e: SerializationException) {
            throw CorruptionException("Unreadable settings", e)
        } catch (e: IllegalArgumentException) {
            throw CorruptionException("Unreadable settings", e)
        } catch (e: IllegalStateException) {
            throw CorruptionException("Unreadable settings", e)
        }
    }

    /**
     * A file without `bufferMinutes` (every v7 file has it; a hand-edited or
     * newer one may not) never stored one: the variant's new-install default,
     * as [AppSettings.fresh]. A stored value is kept (a v7 file's 0 has already
     * become the default in [SettingsMigrations]).
     */
    internal fun withBufferDefault(
        obj: JsonObject,
        variant: Variant = Variant.current,
    ): JsonObject =
        if ("bufferMinutes" in obj) {
            obj
        } else {
            JsonObject(obj + ("bufferMinutes" to JsonPrimitive(variant.bufferDefaultMinutes)))
        }

    override suspend fun writeTo(
        t: AppSettings,
        output: OutputStream,
    ) {
        output.write(
            StoreJson.encodeToString(AppSettings.serializer(), t.copy(schemaVersion = SETTINGS_SCHEMA_VERSION)).encodeToByteArray(),
        )
    }
}
