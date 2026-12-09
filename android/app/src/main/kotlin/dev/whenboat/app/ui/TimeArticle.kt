package dev.whenboat.app.ui

import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import dev.whenboat.core.engine.fill

/**
 * The app's own words with a time in them, once their `%1$s` is filled. A
 * translation that puts an article before the time says `{time|art}`
 * (Spanish `Recordatorio para {time|art} %1$s`), and the engine's [fill]
 * picks the word from that same time in [lang]: `la 1:00 p. m.`,
 * `las 5:00 p. m.`, `las 13:00`, never a hard-coded `las`
 * (docs/localization.md, "App and page chrome"). Words without one come back
 * as they are; a language whose catalog lacks the form drops the
 * placeholder instead of crashing.
 */
fun withTimeArticle(
    lang: String,
    text: String,
    time: String,
): String =
    if ('{' !in text) {
        text
    } else {
        runCatching { fill(lang, text, mapOf("time" to time)) }.getOrElse { text.replace("{time|art} ", "") }
    }

/** [stringResource] with [time] as its `%1$s`, the time's article filled ([withTimeArticle]) in the screen's language. */
@Composable
fun timedString(
    @StringRes id: Int,
    time: String,
): String = withTimeArticle(rememberEngineLanguage(), stringResource(id, time), time)
