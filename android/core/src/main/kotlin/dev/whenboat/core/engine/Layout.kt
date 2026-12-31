package dev.whenboat.core.engine

/**
 * Layout splits of the engine's own words, read back from the catalog's
 * templates so they hold in every language and never change a word: joining
 * the parts with single spaces gives back the engine's text exactly.
 *
 * Rules: docs/design/components.md.
 */
data class LayoutFigure(
    val number: String,
    val unit: String,
)

data class LayoutCountdown(
    val lead: String,
    val figures: List<LayoutFigure>,
)

private val COUNTDOWN_KEYS =
    listOf("answer.leaveIn", "answer.leavePlaceIn", "answer.leaveElsewhereIn").flatMap { key ->
        listOf("HrMin", "Hr", "Min").map { key + it }
    }
private val DEPARTS_KEYS = listOf("gate.departsInHrMin", "gate.departsInHr", "gate.departsInMin")

// Both braces escaped: Android's ICU regex rejects a bare `}` (the JVM accepts it), and the app crashed at launch.
private val PLACEHOLDER = Regex("""^\{\w+\}$""")
private val NUMBER = Regex("""^\d+$""")

/** A place the rider named (`Leave {place} in {n} min`): one or more words. */
private const val PLACE = "{place}"

/**
 * `Leave here in 12 min` → lead `Leave here in` + `12` `min` (`Sal de aquí en 1 h 15 min`, `Đi
 * sau 2 giờ`). Null for any other headline, and for a language whose
 * countdown starts with its number (`12 分鐘後從這裡出發`), which is one line.
 * [departs]: `Departs in 32 min` splits too, where it is the answer ([AnswerState.Untimed]).
 */
fun countdownLayout(
    headline: String,
    lang: String = ENGLISH,
    departs: Boolean = false,
): LayoutCountdown? =
    (if (departs) DEPARTS_KEYS else COUNTDOWN_KEYS).firstNotNullOfOrNull { key -> matchCountdown(headline, template(lang, key)) }

@Suppress("ReturnCount") // Not a countdown shape, not this headline, else the parts.
private fun matchCountdown(
    headline: String,
    template: String,
): LayoutCountdown? {
    val shape = template.split(" ")
    val first = shape.indexOfFirst { it != PLACE && PLACEHOLDER.matches(it) }
    if (first <= 0) return null
    val words = headline.split(" ")
    val tail = shape.drop(first).chunked(2)
    val pairs = tail.all { it.size == 2 && PLACEHOLDER.matches(it[0]) && !PLACEHOLDER.matches(it[1]) }
    if (words.size < shape.size || !pairs) return null
    val lead = words.dropLast(shape.size - first)
    val figures = words.drop(lead.size).chunked(2).map { (n, u) -> LayoutFigure(n, u) }
    val same = leadMatches(lead, shape.take(first)) && figures.map { it.unit } == tail.map { it[1] }
    return if (same && figures.all { NUMBER.matches(it.number) }) LayoutCountdown(lead.joinToString(" "), figures) else null
}

private fun leadMatches(
    words: List<String>,
    shape: List<String>,
): Boolean {
    val place = shape.indexOf(PLACE)
    if (place < 0) return words == shape
    val after = shape.drop(place + 1)
    return words.size >= shape.size && words.take(place) == shape.take(place) && words.takeLast(after.size) == after
}

/**
 * The glance title `Leave 5:00` → `Leave` + `5:00` (`Sal a las` + `5:00`).
 * Null when the time isn't last (`5:00 出發`) or the text is anything else.
 */
fun glanceLeaveLayout(
    headline: String,
    lang: String = ENGLISH,
): Pair<String, String>? {
    val i = headline.lastIndexOf(' ')
    if (i <= 0) return null
    val time = headline.substring(i + 1)
    val ok = time.firstOrNull()?.isDigit() == true && glanceLeave(lang, time) == headline
    return if (ok) headline.substring(0, i) to time else null
}
