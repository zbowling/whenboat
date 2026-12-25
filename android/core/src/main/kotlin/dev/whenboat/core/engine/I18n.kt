// The engine's language input (docs/localization.md, "Engine strings"). Every
// rider-facing string the engine builds comes from one template in the
// catalog (service/fixtures/strings/<lang>.json, generated into
// EngineCatalog.kt), never from the platform's locale data. A port of the
// TypeScript reference, web/src/lib/engine/i18n.ts: same rules, same output.
@file:Suppress("TooManyFunctions") // i18n.ts's helpers, one each.

package dev.whenboat.core.engine

/** The default language, and the one every English fixture pins. */
const val ENGLISH = "en"

private val PLACEHOLDER = Regex("""\{([A-Za-z][A-Za-z0-9]*)(?:\|([A-Za-z][A-Za-z0-9]*))?\}""")
private val DIGITS = Regex("[0-9]+")
private val DECIMAL_AFTER = Regex("""^\.[0-9]""")

/** The engine's templates, with the app pack's words laid over them. */
@Volatile
private var words: Map<String, Map<String, String>> = engineCatalog

/** Lays an app pack's words over the built-in ones, before the app says anything. */
fun useWords(text: Map<String, Map<String, String>>) {
    words = lay(text, engineCatalog)
}

/**
 * [catalog] with other templates laid over it. One is left out unless [tr] can fill it with what it gives the
 * template it replaces; a new key takes no values.
 *
 * Flow: docs/flows/app-content.md#lay-the-words-over-the-built-in-ones
 */
fun lay(
    text: Map<String, Map<String, String>>,
    catalog: Map<String, Map<String, String>>,
): Map<String, Map<String, String>> =
    catalog.mapValues { (lang, table) ->
        table + text[lang].orEmpty().filter { (key, template) -> !key.startsWith("@") && fits(template, table[key], table) }
    }

private fun fits(
    template: String,
    replaced: String?,
    table: Map<String, String>,
): Boolean {
    fun names(of: String) = PLACEHOLDER.findAll(of).map { it.groupValues[1] }.toSet()
    val forms = PLACEHOLDER.findAll(template).map { it.groupValues[2] }.filter { it.isNotEmpty() }
    return PLACEHOLDER.replace(template, "").none { it == '{' || it == '}' } &&
        names(template) == replaced?.let(::names).orEmpty() &&
        forms.all { "@$it.one" in table && "@$it.other" in table }
}

/** Whether [tr] can fill the template [key] with no more than [values]. */
internal fun fits(
    key: String,
    lang: String,
    values: Set<String> = emptySet(),
): Boolean = words[lang]?.get(key)?.let { t -> PLACEHOLDER.findAll(t).all { it.groupValues[1] in values } } == true

/** True when the catalog has [lang] (`en`, `es`, `zh-Hant`, `zh-Hans`, `tl`, `vi`). */
fun isEngineLanguage(lang: String): Boolean = lang in engineCatalog

private fun table(lang: String): Map<String, String> = words[lang] ?: words.getValue(ENGLISH)

/** A key's raw template, placeholders unfilled. */
internal fun template(
    lang: String,
    key: String,
): String = table(lang)[key] ?: error("no engine string $key in $lang")

/**
 * The plural form a value takes: `one` when its first run of ASCII digits is
 * the whole number 1 (`1`, `1:20`, `01:20`, `下午1:20`), `other` otherwise
 * (`0`, `2`, `1.5`, `12:05`, no digits).
 */
fun formIndex(value: String): String {
    val m = DIGITS.find(value)
    val one = m != null && m.value.trimStart('0') == "1" && !DECIMAL_AFTER.containsMatchIn(value.substring(m.range.last + 1))
    return if (one) "one" else "other"
}

/**
 * The template [key] in [lang], filled: `{name}` takes `params[name]`, and
 * `{name|form}` the language's form `form` for that value ([formIndex]). A
 * missing key, placeholder or form throws: the catalog's check makes that a
 * bug, never a rider's text. A language the catalog lacks reads English.
 */
fun tr(
    lang: String,
    key: String,
    vararg params: Pair<String, Any>,
): String {
    val template = table(lang)[key] ?: error("no engine string $key in $lang")
    return fill(lang, template, params.toMap(), key)
}

/** Whether the catalog has [key]: for a key that comes from data. */
fun hasString(
    lang: String,
    key: String,
): Boolean = key in table(lang)

/** [tr] with the parameters as a map. */
fun trMap(
    lang: String,
    key: String,
    params: Map<String, Any>,
): String {
    val template = table(lang)[key] ?: error("no engine string $key in $lang")
    return fill(lang, template, params, key)
}

/**
 * Fills a template by the catalog's rules, with [lang]'s forms: for words
 * kept outside the engine catalog that need the same `{x|form}` words.
 */
fun fill(
    lang: String,
    template: String,
    params: Map<String, Any> = emptyMap(),
    key: String = template,
): String {
    val words = table(lang)
    return PLACEHOLDER.replace(template) { m ->
        val name = m.groupValues[1]
        val form = m.groupValues[2]
        val s = params[name]?.toString() ?: error("string $key needs {$name}")
        if (form.isEmpty()) {
            s
        } else {
            words["@$form.${formIndex(s)}"] ?: error("no form $form in $lang")
        }
    }
}

/**
 * The first supported language among the rider's preferred ones
 * (docs/localization.md, "Matching"): `zh-TW`, `zh-HK`, `zh-MO` and any
 * `zh-Hant…` → `zh-Hant`; any other `zh…` → `zh-Hans`; `fil…`, `tl…` → `tl`;
 * `es…` → `es`; `vi…` → `vi`; `en…` → `en`. None: `en`. An explicit
 * `Hans` script wins over a region (`zh-Hans-HK` is Simplified), as
 * Android's own resource matching reads it.
 */
fun matchLanguage(preferred: List<String>): String = preferred.firstNotNullOfOrNull(::matchOne) ?: ENGLISH

private val TRADITIONAL = setOf("hant", "tw", "hk", "mo")

private fun matchOne(raw: String): String? {
    val parts = raw.lowercase().replace('_', '-').split("-")
    return when (parts.first()) {
        "zh" -> if ("hans" !in parts && parts.drop(1).any { it in TRADITIONAL }) "zh-Hant" else "zh-Hans"
        "fil", "tl" -> "tl"
        "es" -> "es"
        "vi" -> "vi"
        "en" -> ENGLISH
        else -> null
    }
}

/** The vehicle word a phrase is built on: the ferry, or Woodstock's shuttle. */
enum class Noun(
    val key: String,
) {
    FERRY("ferry"),
    SHUTTLE("shuttle"),
    ;

    companion object {
        fun of(n: String): Noun = if (n == "shuttle") SHUTTLE else FERRY
    }
}

/** How a boat is named around its time. */
enum class VehicleForm(
    val key: String,
) {
    /** `5:20 ferry`: the label inside a line (Spanish `inicio de viaje a las 5:20`) */
    TIME("time"),

    /** The label when it starts a line (Spanish `Inicio de viaje a las 5:20`) */
    TIME_START("timeStart"),

    /**
     * The shown name as the subject that starts a note: `5:20 ferry skips this stop`
     * (Spanish `El ferry de las 5:20 no para aquí`).
     */
    TIME_SUBJECT("timeSubject"),

    /** `the 5:20 ferry` */
    THE_TIME("theTime"),

    /** `The 5:20 ferry` */
    THE_TIME_START("theTimeStart"),
}

/** `5:20 ferry`, `the 5:20 ferry`, `The 5:20 ferry` (or the shuttle's). */
fun vehicle(
    lang: String,
    noun: Noun,
    form: VehicleForm,
    time: String,
): String = tr(lang, "${noun.key}.${form.key}", "time" to time)

/** The spoken form of a ` · `-joined line: `, ` (`，` in Chinese). */
fun said(
    lang: String,
    s: String,
): String = s.replace(" · ", tr(lang, "punct.spokenSeparator"))

/** `Gate G`, shown and heard. Pinned by gates/cases.json `labels`. */
fun gateLabel(
    gate: String,
    lang: String = ENGLISH,
): String = tr(lang, "boardingGate", "gate" to gate)

/**
 * A line about one boat, ending with the gate it boards at: `Leave here by
 * 5:00 · 5:20 ferry · Gate G`. The line as it is where the terminal has no gates.
 * Flow: docs/flows/answer.md#name-the-gate
 */
fun afterGate(
    text: String,
    gate: String?,
    lang: String,
): String = gate?.let { tr(lang, "boardingGate.after", "text" to text, "gate" to gateLabel(it, lang)) } ?: text

/**
 * Sentences joined and ended as the language does (`. ` and `.`; `。` in
 * Chinese). A sentence that already ends with the mark (Spanish `5:20 p. m.`)
 * takes no second one.
 */
fun sentences(
    lang: String,
    parts: List<String>,
): String {
    val join = tr(lang, "punct.sentenceJoin")
    val end = tr(lang, "punct.sentenceEnd")
    val rest = if (join.startsWith(end)) join.substring(end.length) else join
    return parts
        .mapIndexed { i, p ->
            val last = i == parts.size - 1
            p +
                when {
                    last -> if (p.endsWith(end)) "" else end
                    p.endsWith(end) -> rest
                    else -> join
                }
        }.joinToString("")
}

/**
 * The first sentence of spoken text, without its own mark: everything before
 * the first sentence join whose mark isn't inside the language's day period
 * (`a. m.`). A join right after a whole day period ends the sentence there,
 * and the period keeps its mark (`Sal a las 6:50 a. m.`).
 */
@Suppress("ReturnCount") // A period's own mark, the first join, else the whole text.
fun firstSentence(
    lang: String,
    spoken: String,
): String {
    val join = tr(lang, "punct.sentenceJoin")
    val end = tr(lang, "punct.sentenceEnd")
    val periods = listOf(tr(lang, "time.am"), tr(lang, "time.pm")).filter { it.contains(end) }
    var i = spoken.indexOf(join)
    while (i >= 0) {
        val head = spoken.substring(0, minOf(spoken.length, i + end.length))
        if (periods.any { head.endsWith(it) }) return head
        val inside =
            periods.any { p ->
                (0 until p.length).any { k -> p.startsWith(end, k) && i - k >= 0 && spoken.startsWith(p, i - k) }
            }
        if (!inside) return spoken.substring(0, i)
        i = spoken.indexOf(join, i + 1)
    }
    return if (spoken.endsWith(end) && periods.none { spoken.endsWith(it) }) spoken.dropLast(end.length) else spoken
}

/** `A`, `A and B`, `A, B and C` (TypeScript's `listOf`). */
fun listOfWords(
    lang: String,
    items: List<String>,
): String {
    if (items.size <= 1) return items.firstOrNull() ?: ""
    return tr(
        lang,
        "list.and",
        "list" to items.dropLast(1).joinToString(tr(lang, "list.separator")),
        "last" to items.last(),
    )
}

/** [s] with its first letter in upper case (`leave 5:00` → `Leave 5:00`); scripts without case are unchanged. */
fun capitalizeFirst(s: String): String = s.replaceFirstChar { it.titlecase() }

/**
 * A glance surface's title in leave states: `Leave 5:00` (never a countdown),
 * the row's `leave {time}` with a capital (`Sal a las 5:00`, `5:00 出發`).
 */
fun glanceLeave(
    lang: String,
    time: String,
): String = capitalizeFirst(tr(lang, "row.leave", "time" to time))
