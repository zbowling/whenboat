// Advisory banners: which notice a view shows (docs/domain/advisories.md).
// Pinned by service/fixtures/advisories/cases.json (`hashVectors`,
// `dismissKeys`, `routeIds`, `cases`). The web board and Apple implement the
// same rules.
//
// The input is the cached GET /alerts list exactly as received: hand-written
// WhenBoat advisories (`source: "whenboat"`) and operator alerts. Items are
// validated one by one here, so one bad item never hides the others. An
// advisory is a banner only: nothing here touches the answer, the rows or
// reminders. Header and description are the author's words, shown verbatim;
// every other string comes from this file.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DayFile
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.net.URI
import java.net.URISyntaxException
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException

enum class AdvisorySource(
    val wire: String,
) {
    WhenBoat("whenboat"),
    Operator("operator"),
}

enum class AdvisoryGlyph { Info, NoService }

/**
 * Fixed UI words for the banner and the list (pinned by the fixture's `labels`).
 * Not called by the app: it shows them in the rider's language ([advisoryLabels]).
 */
object AdvisoryLabels {
    const val MORE_LINK = "Details"
    const val DISMISS = "Dismiss"
    const val LIST_TITLE = "Notices for this route"
    const val NO_SERVICE_GLYPH = "No service"
}

/** [AdvisoryLabels]' words in [lang]. */
data class AdvisoryWords(
    val moreLink: String,
    val dismiss: String,
    val listTitle: String,
    val noServiceGlyph: String,
)

/** The banner's and list's fixed words in [lang] (`en` equals [AdvisoryLabels]). */
fun advisoryLabels(lang: String = ENGLISH): AdvisoryWords =
    AdvisoryWords(
        moreLink = tr(lang, "advisory.more"),
        dismiss = tr(lang, "advisory.dismiss"),
        listTitle = tr(lang, "advisory.listTitle"),
        noServiceGlyph = tr(lang, "advisory.noService"),
    )

private const val MAX_AGE_HOURS = 48L

/** A list nobody has confirmed for this long is not shown at all. */
val ADVISORY_MAX_AGE: Duration = Duration.ofHours(MAX_AGE_HOURS)

/** The viewed pair. [routeIds] come from [pairRouteIds]. */
data class AdvisoryView(
    val region: String,
    val from: String,
    val to: String,
    val routeIds: List<String>,
    /**
     * False on a pair none of whose operators has realtime ([operatorAlerts]):
     * `source: operator` items are another operator's and are dropped before
     * every other rule.
     */
    val operatorAlerts: Boolean = true,
)

data class AdvisoryInput(
    val now: Instant,
    /** The board's zone: attribution times and dates are rendered in it. */
    val timeZone: String,
    val clock: ClockFormat,
    /** The manifest's operator name when it lists exactly one operator, else `Operator`. */
    val operatorName: String,
    val view: AdvisoryView,
    /** When the cached list was last confirmed by a 200 or 304; null if never. */
    val fetchedAt: Instant?,
    /** The cached `alerts` array, as received (unvalidated). */
    val alerts: List<JsonElement>,
    /** This device's dismissal keys. */
    val dismissed: Collection<String>,
    /** The language of the attribution and count (docs/localization.md). */
    val lang: String = ENGLISH,
)

data class AdvisoryItem(
    val source: AdvisorySource,
    val id: String,
    val glyph: AdvisoryGlyph,
    /** Verbatim. */
    val header: String,
    /** Verbatim, or null (list only). */
    val description: String?,
    /** An absolute https URL with a host, or null. */
    val url: String?,
    /** `WhenBoat advisory · updated 9:12 AM`, `San Francisco Bay Ferry alert`. */
    val attribution: String,
    val dismissKey: String,
)

data class AdvisorySelection(
    /** Every visible item, banner first. */
    val list: List<AdvisoryItem> = emptyList(),
    val banner: AdvisoryItem? = null,
    val more: Int = 0,
    /** `2 other notices`, or null. */
    val moreLabel: String? = null,
    /** The next instant the selection can change without a new fetch. */
    val nextChange: Instant? = null,
)

// ---------- hashing and keys ----------

private const val FNV_OFFSET = 0x811c9dc5.toInt()
private const val FNV_PRIME = 0x01000193
private const val BYTE_MASK = 0xff
private const val HEX = 16
private const val HASH_DIGITS = 8

/** FNV-1a 32-bit over the UTF-8 bytes of [s], as 8 lowercase hex digits. */
fun fnv1a32(s: String): String {
    var h = FNV_OFFSET
    for (b in s.toByteArray(Charsets.UTF_8)) {
        h = (h xor (b.toInt() and BYTE_MASK)) * FNV_PRIME
    }
    return Integer.toUnsignedString(h, HEX).padStart(HASH_DIGITS, '0')
}

/**
 * `{region}|{source}|{id}|{hash}`; the hash covers header and description, as received.
 * Flow: docs/flows/advisories.md#dismiss-it
 */
fun advisoryDismissKey(
    region: String,
    source: AdvisorySource,
    id: String,
    header: String,
    description: String?,
): String = "$region|${source.wire}|$id|${fnv1a32("$header\u0000${description.orEmpty()}")}"

// ---------- the viewed pair ----------

/**
 * Sorted distinct routeId of every trip in any cached day file that visits
 * [from] and later visits [to] (the board's sailing rule, whatever the pickup,
 * drop-off or realtime status). Not limited to today: the water shuttle has no
 * Monday trips, but Sunday's file still names its route.
 */
fun pairRouteIds(
    days: Iterable<DayFile>,
    from: String,
    to: String,
): List<String> =
    days
        .flatMap { it.trips }
        .filter { visitsInOrder(it, from, to) }
        .map { it.routeId }
        .distinct()
        .sorted()

// ---------- validation ----------

private const val RANK_NO_SERVICE = 0
private const val RANK_REDUCED = 1
private const val RANK_OTHER = 2
private val RANK1 = setOf("REDUCED_SERVICE", "SIGNIFICANT_DELAYS", "DETOUR", "MODIFIED_SERVICE")

/** Hour 00–23, minute and second 00–59, offset ±00:00–23:59. The day is checked separately. */
private val INSTANT =
    Regex("""^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$""")

/** `https://`, then a host right away. */
private val HTTPS_PREFIX = Regex("""^https://[^/?#]""")
private const val C1_END = '\u009f'
private const val DEL = '\u007f'
private const val BOM = '\uFEFF'

private data class Period(
    val start: Instant?,
    val end: Instant?,
) {
    fun contains(now: Instant) = (start == null || start <= now) && (end == null || now < end)
}

/** What the rider reads: verbatim header and description, the link, when it was last edited. */
private class ItemText(
    val header: String,
    val description: String?,
    val url: String?,
    val updatedAt: Instant?,
)

private class Scope(
    val routes: List<String>,
    val terminals: List<String>,
)

private class Valid(
    val source: AdvisorySource,
    val id: String,
    val text: ItemText,
    val rank: Int,
    val scope: Scope,
    val periods: List<Period>,
)

private val JsonElement?.string: String?
    get() = (this as? JsonPrimitive)?.takeIf { it.isString }?.content

private fun JsonElement?.strings(): List<String>? = (this as? JsonArray)?.map { it.string }?.takeIf { null !in it }?.filterNotNull()

/** A day that exists in the proleptic Gregorian calendar (Feb 30 never rolls over to Mar 2). */
private fun realDay(
    y: String,
    m: String,
    d: String,
): Boolean = runCatching { LocalDate.of(y.toInt(), m.toInt(), d.toInt()) }.isSuccess

/**
 * An RFC 3339 instant with `Z` or an offset, or null when unreadable. The day
 * must exist, there is no hour 24 or second 60, and an instant without an
 * offset is never read as local time.
 */
private fun instant(x: JsonElement?): Instant? =
    x.string
        ?.uppercase()
        ?.takeIf { s -> INSTANT.matchEntire(s)?.destructured?.let { (y, m, d) -> realDay(y, m, d) } == true }
        ?.let { s ->
            try {
                OffsetDateTime.parse(s).toInstant()
            } catch (_: DateTimeParseException) {
                null
            }
        }

private fun forbiddenInUrl(c: Char) = c.isWhitespace() || c == '\\' || c <= '\u001f' || c in DEL..C1_END || c == BOM

private fun hasHost(s: String): Boolean =
    try {
        !URI(s).host.isNullOrEmpty()
    } catch (_: URISyntaxException) {
        false
    }

/**
 * The `Details` link, or null. Checked on the text as received, not on what a
 * forgiving parser makes of it: `https:/host`, `https:host`, `https:///host`
 * and `https:\\host` are refused on every platform.
 */
private fun httpsUrl(x: JsonElement?): String? =
    x.string?.takeIf { s -> HTTPS_PREFIX.containsMatchIn(s) && s.none(::forbiddenInUrl) && hasHost(s) }

/** A period bound: [value] null when unbounded (absent or null). A bound that can't be read is no Bound at all. */
private class Bound(
    val value: Instant?,
)

private fun bound(x: JsonElement?): Bound? =
    when (x) {
        null, JsonNull -> Bound(null)
        else -> instant(x)?.let(::Bound)
    }

private fun period(p: JsonElement): Period? {
    val o = p as? JsonObject
    val start = o?.let { bound(it["start"]) }
    val end = o?.let { bound(it["end"]) }
    return if (start != null && end != null) Period(start.value, end.value) else null
}

/** Every period readable, or null (the item is dropped): a missing array never means "always active". */
private fun periods(x: JsonElement?): List<Period>? = (x as? JsonArray)?.map(::period)?.takeIf { null !in it }?.filterNotNull()

/** Absent or null: an operator alert (older servers). Anything but `whenboat` / `operator`: dropped. */
private fun source(x: JsonElement?): AdvisorySource? =
    when (x) {
        null, JsonNull -> AdvisorySource.Operator
        else -> AdvisorySource.entries.firstOrNull { it.wire == x.string }
    }

/** A missing or malformed scope drops the item: it never turns region-wide. */
private fun scope(o: JsonObject): Scope? {
    val routes = o["routes"].strings()
    val terminals = o["terminals"].strings()
    return if (routes != null && terminals != null) Scope(routes, terminals) else null
}

private fun rank(effect: String?): Int =
    when (effect) {
        "NO_SERVICE" -> RANK_NO_SERVICE
        in RANK1 -> RANK_REDUCED
        else -> RANK_OTHER
    }

/** `(source, id)`: a non-empty string id and a known (or absent) source, else null. */
private fun key(o: JsonObject): Pair<AdvisorySource, String>? {
    val id = o["id"].string?.takeIf { it.isNotEmpty() }
    return source(o["source"])?.let { source -> id?.let { source to it } }
}

/** Verbatim header (shown untrimmed, but one of only whitespace is no header), description, link and last edit. */
private fun itemText(o: JsonObject): ItemText? =
    o["header"].string?.takeIf { it.isNotBlank() }?.let { header ->
        ItemText(header, o["description"].string?.takeIf { it.isNotEmpty() }, httpsUrl(o["url"]), instant(o["updatedAt"]))
    }

/** Scope and periods, both well-formed, or null. */
private fun reach(o: JsonObject): Pair<Scope, List<Period>>? {
    val scope = scope(o)
    val periods = periods(o["activePeriods"])
    return if (scope != null && periods != null) scope to periods else null
}

/** One item, or null when it must be dropped (docs/domain/advisories.md, "Malformed data"). */
private fun validate(x: JsonElement): Valid? {
    val o = x as? JsonObject ?: return null
    val key = key(o)
    val text = itemText(o)
    val reach = reach(o)
    return if (key != null && text != null && reach != null) {
        Valid(key.first, key.second, text, rank(o["effect"].string), reach.first, reach.second)
    } else {
        null
    }
}

// ---------- selection ----------

private fun Valid.ended(now: Instant) = periods.isNotEmpty() && periods.all { it.end != null && it.end <= now }

private fun Valid.active(now: Instant) = periods.isEmpty() || periods.any { it.contains(now) }

/** The latest start among the periods containing [now]; null starts and no periods sort oldest. */
private fun Valid.activeStart(now: Instant): Instant =
    periods.filter { it.contains(now) }.mapNotNull { it.start }.maxOrNull() ?: Instant.MIN

/** `9:12 AM` when the edit was on the local date of now, else `Mon Nov 30`. */
private fun updated(
    at: Instant,
    input: AdvisoryInput,
): String {
    val day = localDate(at, input.timeZone)
    return if (day ==
        localDate(input.now, input.timeZone)
    ) {
        fullTime(at, input.timeZone, input.clock, input.lang)
    } else {
        absoluteDate(day, input.lang)
    }
}

private fun Valid.attribution(input: AdvisoryInput): String =
    when {
        source == AdvisorySource.Operator -> tr(input.lang, "advisory.operatorAlert", "operator" to input.operatorName)
        text.updatedAt == null -> tr(input.lang, "advisory.whenboat")
        else -> tr(input.lang, "advisory.whenboatUpdated", "when" to updated(text.updatedAt, input))
    }

private val visibleOrder =
    compareBy<Pair<Valid, Instant>>({ it.first.rank })
        .thenByDescending { it.second }
        .thenBy { it.first.id }
        .thenBy { if (it.first.source == AdvisorySource.WhenBoat) 0 else 1 }

/** Flow: docs/flows/advisories.md#select-the-banner */
fun selectAdvisories(input: AdvisoryInput): AdvisorySelection {
    val now = input.now
    val view = input.view
    // 1. Cache age: a list nobody has confirmed for 48 h isn't shown at all.
    val fetchedAt = input.fetchedAt?.takeIf { Duration.between(it, now) < ADVISORY_MAX_AGE } ?: return AdvisorySelection()

    // 2. Validate; for a repeated (source, id) the first valid item wins.
    val valid =
        input.alerts
            .mapNotNull(::validate)
            .filter { view.operatorAlerts || it.source != AdvisorySource.Operator }
            .distinctBy { it.source to it.id }

    // 3–5. Scope, dismissed, ended → candidates.
    val dismissed = input.dismissed.toSet()
    val routeIds = view.routeIds.toSet()
    val candidates =
        valid
            .filter { v ->
                v.scope.routes.any { it in routeIds } ||
                    view.from in v.scope.terminals ||
                    view.to in v.scope.terminals ||
                    (v.scope.routes.isEmpty() && v.scope.terminals.isEmpty())
            }.map { v -> v to advisoryDismissKey(view.region, v.source, v.id, v.text.header, v.text.description) }
            .filter { (v, key) -> key !in dismissed && !v.ended(now) }

    // 6–7. Active at now, in order.
    val keys = candidates.associate { (v, key) -> v to key }
    val visible =
        candidates
            .map { it.first }
            .filter { it.active(now) }
            .map { it to it.activeStart(now) }
            .sortedWith(visibleOrder)
            .map { it.first }

    // 9. The next instant anything can change: a period boundary, or the cache cutoff.
    val boundaries = candidates.flatMap { (v, _) -> v.periods.flatMap { listOfNotNull(it.start, it.end) } }.filter { it > now }
    val cutoff = fetchedAt.plus(ADVISORY_MAX_AGE).takeIf { candidates.isNotEmpty() }
    val next = (boundaries + listOfNotNull(cutoff)).minOrNull()

    // 8. One banner plus a count.
    val list =
        visible.map { v ->
            AdvisoryItem(
                source = v.source,
                id = v.id,
                glyph = if (v.rank == RANK_NO_SERVICE) AdvisoryGlyph.NoService else AdvisoryGlyph.Info,
                header = v.text.header,
                description = v.text.description,
                url = v.text.url,
                attribution = v.attribution(input),
                dismissKey = keys.getValue(v),
            )
        }
    val more = maxOf(0, list.size - 1)
    return AdvisorySelection(
        list,
        list.firstOrNull(),
        more,
        if (more >
            0
        ) {
            tr(input.lang, "advisory.moreCount", "n" to more)
        } else {
            null
        },
        next,
    )
}
