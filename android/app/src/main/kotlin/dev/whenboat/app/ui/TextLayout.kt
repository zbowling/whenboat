// Line-breaking help for the engine's text. These only swap ordinary spaces
// for no-break spaces where a wrap would read badly; the words are untouched,
// so the text still equals the engine's (and TalkBack reads it the same).
// Rules: docs/localization.md.
package dev.whenboat.app.ui

/** The engine's periods in every language (`time.am` / `time.pm`): `PM`, `p. m.`, `CH`. */
private val TIME_AND_PERIOD = Regex("""(\d{1,2}:\d{2}) (AM|PM|SA|CH|[ap]\. m\.)""")
private const val NBSP = " "

/** `5:00 PM` (`5:00 p. m.`) never splits into `5:00` / `PM` when a line wraps. */
fun String.keepTimesTogether(): String = replace(TIME_AND_PERIOD) { "${it.groupValues[1]}$NBSP${it.groupValues[2].replace(" ", NBSP)}" }

/** A number and its unit in every language the app speaks: `15 min`, `1 h`, `15 phút`, `1 giờ`, `5 minuto`, `1 oras`, `0.6 mi`. */
private val NUMBER_AND_UNIT = Regex("""(\d) (min|minutos?|minutong|hr|h|mi|km|oras|phút|giờ)(?!\p{L})""")

/** Chinese `31 分鐘`, `1 小時`: a line may break between any two ideographs, so the unit holds together too. */
private val NUMBER_AND_HAN_UNIT = Regex("""(\d) ([分小])([鐘钟時时])""")

/** Word joiner: no break on either side, and nothing drawn. */
private const val WJ = "\u2060"

/**
 * A number never splits from its unit when a line wraps (`31` / `分鐘`), as
 * Apple's `DotSeparatedText.keepingTogether` does.
 */
fun String.keepUnitsTogether(): String =
    replace(NUMBER_AND_UNIT) { m -> m.destructured.let { (n, unit) -> "$n$NBSP$unit" } }
        .replace(NUMBER_AND_HAN_UNIT) { m -> m.destructured.let { (n, first, second) -> "$n$NBSP$first$WJ$second" } }

/**
 * Times and durations kept whole (`5:00 PM`, `8 min`, `31 分鐘`): every
 * line the app lays out goes through this or [forWrapping], so a number
 * never splits from its unit or period anywhere, in any language.
 */
fun String.keepNumbersWhole(): String = keepTimesTogether().keepUnitsTogether()

private val LAST_LETTER = Regex(""" ([A-Z])$""")

/** A part ending in a gate's letter keeps it on the line of the word before: `Gate G`, `Puerta G`. */
fun String.keepLastLetter(): String = replace(LAST_LETTER) { "$NBSP${it.groupValues[1]}" }

/** Times and durations kept whole, and a middle dot kept with the part before it: `… alert at 5:00 PM`. */
fun String.forWrapping(): String = keepNumbersWhole().replace(" · ", "$NBSP· ")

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
