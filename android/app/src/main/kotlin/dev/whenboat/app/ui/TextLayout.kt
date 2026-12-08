// Line-breaking help for the engine's text. These only swap ordinary spaces
// for no-break spaces where a wrap would read badly; the words are untouched,
// so the text still equals the engine's (and TalkBack reads it the same).
package dev.whenboat.app.ui

/** The engine's periods in every language (`time.am` / `time.pm`): `PM`, `p. m.`, `CH`. */
private val TIME_AND_PERIOD = Regex("""(\d{1,2}:\d{2}) (AM|PM|SA|CH|[ap]\. m\.)""")
private const val NBSP = " "

/** `5:00 PM` (`5:00 p. m.`) never splits into `5:00` / `PM` when a line wraps. */
fun String.keepTimesTogether(): String = replace(TIME_AND_PERIOD) { "${it.groupValues[1]}$NBSP${it.groupValues[2].replace(" ", NBSP)}" }

/** Times kept whole, and a middle dot kept with the part before it: `… alert at 5:00 PM`. */
fun String.forWrapping(): String = keepTimesTogether().replace(" · ", "$NBSP· ")

/**
 * Each of [phrases] (place names) kept on one line: `South San Francisco`
 * never splits into `South` / `San Francisco`. Longest first, so a name
 * inside another (`San Francisco`) doesn't break the longer one up.
 */
fun String.keepPhrasesTogether(phrases: Collection<String>): String =
    phrases.sortedByDescending { it.length }.fold(this) { s, p -> s.replace(p, p.replace(" ", NBSP)) }

/**
 * Broken only after a middle dot, never inside a part: `You · 0.6 mi away ·
 * 15 min walk` wraps after `You · 0.6 mi away ·`, never as `0.6 mi` / `away`
 * (components.md, the journey line; JourneyRail's YouLineText doesn't draw
 * the dot that ends a wrapped line).
 */
fun String.wholeParts(): String = split(" · ").joinToString("$NBSP· ") { it.replace(" ", NBSP) }
