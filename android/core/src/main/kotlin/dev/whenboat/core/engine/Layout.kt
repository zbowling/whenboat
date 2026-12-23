package dev.whenboat.core.engine

/**
 * Layout splits of the engine's own words, read back from the catalog's
 * templates so they hold in every language and never change a word: joining
 * the parts with single spaces gives back the engine's text exactly.
 */
data class LayoutFigure(
    val number: String,
    val unit: String,
)

data class LayoutCountdown(
    val lead: String,
    val figures: List<LayoutFigure>,
)

private val COUNTDOWN_KEYS = listOf("answer.leaveInHrMin", "answer.leaveInHr", "answer.leaveInMin")
private val DEPARTS_KEYS = listOf("gate.departsInHrMin", "gate.departsInHr", "gate.departsInMin")

// Both braces escaped: Android's ICU regex rejects a bare `}` (the JVM accepts it), and the app crashed at launch.
private val PLACEHOLDER = Regex("""^\{\w+\}$""")
private val NUMBER = Regex("""^\d+$""")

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
    val first = shape.indexOfFirst { PLACEHOLDER.matches(it) }
    if (first <= 0) return null
    val words = headline.split(" ")
    val tail = shape.drop(first)
    val ok =
        tail.size % 2 == 0 &&
            words.size == shape.size &&
            words.take(first) == shape.take(first) &&
            tail.chunked(2).all { (n, u) -> PLACEHOLDER.matches(n) && !PLACEHOLDER.matches(u) }
    if (!ok) return null
    val figures = words.drop(first).chunked(2).map { (n, u) -> LayoutFigure(n, u) }
    val units = tail.chunked(2).map { it[1] }
    return if (figures.all { NUMBER.matches(it.number) } && figures.map { it.unit } == units) {
        LayoutCountdown(words.take(first).joinToString(" "), figures)
    } else {
        null
    }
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
