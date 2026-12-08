// The app's language (docs/localization.md): the system's, or one the rider
// picks in Settings → Display → Language. Android 13+ stores the pick itself
// (LocaleManager, the same setting as system Settings → Apps → Language);
// Android 10–12 keep it in one small preference on this device, applied to
// every context the app creates (attachBaseContext). Nothing is sent anywhere.
package dev.whenboat.app.locale

import android.app.Activity
import android.app.LocaleManager
import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import android.os.Build
import android.os.LocaleList
import androidx.core.content.edit
import java.util.Locale

/**
 * One choice of the Language picker. [tag] is what the app asks Android for
 * (null: follow the system); [nativeName] is how the picker shows it, always
 * in its own language. The ids are docs/localization.md's.
 */
enum class AppLanguage(
    val tag: String?,
    val nativeName: String?,
) {
    System(null, null),
    English("en", "English"),
    Spanish("es", "Español"),
    TraditionalChinese("zh-Hant", "繁體中文"),
    SimplifiedChinese("zh-Hans", "简体中文"),
    Tagalog("tl", "Tagalog"),
    Vietnamese("vi", "Tiếng Việt"),
    ;

    companion object {
        /** The picker's choice for a stored or system-reported tag; an unknown tag is [System]. */
        fun ofTag(tag: String?): AppLanguage =
            if (tag.isNullOrEmpty()) {
                System
            } else {
                entries.firstOrNull { it.tag != null && engineLanguage(it.tag) == engineLanguage(tag) }
                    ?: System
            }
    }
}

/** The engine's language ids (docs/localization.md, "Languages"); `en` is the default. */
object EngineLanguages {
    const val EN = "en"
    const val ES = "es"
    const val ZH_HANT = "zh-Hant"
    const val ZH_HANS = "zh-Hans"
    const val TL = "tl"
    const val VI = "vi"
}

private val TRADITIONAL_REGIONS = setOf("TW", "HK", "MO")

/**
 * docs/localization.md, "Matching", for one language tag: `zh-TW`, `zh-HK`,
 * `zh-MO`, `zh-Hant*` → `zh-Hant`; any other `zh*` → `zh-Hans`; `fil*`,
 * `tl*` → `tl`; `es*` → `es`; `vi*` → `vi`; `en*` → `en`; else null (not
 * supported, try the next preferred language).
 */
fun supportedLanguage(locale: Locale): String? =
    when (locale.language) {
        "zh" -> {
            when {
                locale.script.equals("Hant", ignoreCase = true) -> EngineLanguages.ZH_HANT
                locale.script.equals("Hans", ignoreCase = true) -> EngineLanguages.ZH_HANS
                locale.country.uppercase(Locale.ROOT) in TRADITIONAL_REGIONS -> EngineLanguages.ZH_HANT
                else -> EngineLanguages.ZH_HANS
            }
        }

        "fil", "tl" -> {
            EngineLanguages.TL
        }

        "es" -> {
            EngineLanguages.ES
        }

        "vi" -> {
            EngineLanguages.VI
        }

        "en" -> {
            EngineLanguages.EN
        }

        else -> {
            null
        }
    }

/** [supportedLanguage] for a BCP 47 tag (`zh-TW`, `fil-PH`); `en` when it isn't supported. */
fun engineLanguage(tag: String): String = supportedLanguage(Locale.forLanguageTag(tag)) ?: EngineLanguages.EN

/** The first supported language in the rider's preferred order, else `en`. */
fun engineLanguage(preferred: List<Locale>): String = preferred.firstNotNullOfOrNull(::supportedLanguage) ?: EngineLanguages.EN

/**
 * The language the engine should answer in, one of `en`, `es`, `zh-Hant`,
 * `zh-Hans`, `tl`, `vi`: the rider's pick in Settings, else the first
 * supported language of the system's list, else `en`. The same language the
 * app's chrome resolves to, so the answer and the screen around it agree.
 * Not wired into the engine yet (the engine takes `en` until it is).
 */
fun currentEngineLanguage(context: Context): String {
    AppLocales.chosen(context).tag?.let { return engineLanguage(it) }
    val list = AppLocales.systemLocales(context)
    return engineLanguage((0 until list.size()).map { list[it] })
}

object AppLocales {
    private const val PREFS = "app_language"
    private const val KEY_TAG = "tag"

    /** The rider's pick: [AppLanguage.System] unless they chose one. */
    fun chosen(context: Context): AppLanguage =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val list = context.getSystemService(LocaleManager::class.java)?.applicationLocales
            AppLanguage.ofTag(list?.takeIf { !it.isEmpty }?.get(0)?.toLanguageTag())
        } else {
            AppLanguage.ofTag(storedTag(context))
        }

    /** The system's own languages, whatever the app's pick. */
    fun systemLocales(context: Context): LocaleList =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.getSystemService(LocaleManager::class.java)?.systemLocales ?: LocaleList.getDefault()
        } else {
            Resources.getSystem().configuration.locales
        }

    /**
     * Apply [language]. Android 13+ stores it and recreates the visible
     * activities itself. Below 13 it is stored here, the app's resources
     * switch now (widgets, the tile and notifications read them) and
     * [activity] is recreated.
     */
    fun set(
        context: Context,
        language: AppLanguage,
        activity: Activity? = null,
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.getSystemService(LocaleManager::class.java)?.applicationLocales =
                language.tag?.let { LocaleList.forLanguageTags(it) } ?: LocaleList.getEmptyLocaleList()
            return
        }
        context.applicationContext
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit { if (language.tag == null) remove(KEY_TAG) else putString(KEY_TAG, language.tag) }
        applyTo(context.applicationContext.resources, language.tag)
        activity?.recreate()
    }

    /**
     * For `attachBaseContext` of the application, the activity and the
     * services: below Android 13, a context whose resources use the rider's
     * pick. Android 13+ (and no pick) return [base] unchanged.
     */
    fun wrap(base: Context): Context {
        // Android 13+ applies the pick itself, and reads nothing here.
        val tag = (if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) storedTag(base) else null) ?: return base
        val config = Configuration(base.resources.configuration)
        config.setLocales(LocaleList.forLanguageTags(tag))
        return base.createConfigurationContext(config)
    }

    /** Below Android 13: put the pick back on [resources] after a system configuration change reset it. */
    fun reapply(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) return
        storedTag(context)?.let { applyTo(context.applicationContext.resources, it) }
    }

    private fun storedTag(context: Context): String? =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TAG, null)?.takeIf { it.isNotEmpty() }

    @Suppress("DEPRECATION") // Below Android 13 there is no other way to switch the application's own resources in place.
    private fun applyTo(
        resources: Resources,
        tag: String?,
    ) {
        val config = Configuration(resources.configuration)
        config.setLocales(tag?.let { LocaleList.forLanguageTags(it) } ?: Resources.getSystem().configuration.locales)
        resources.updateConfiguration(config, resources.displayMetrics)
    }
}
