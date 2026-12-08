import Foundation

/// The engine's language on this device (docs/localization.md, "Matching"):
/// the localization the system picked for this bundle (it follows the
/// per-app language in Settings), else the rider's preferred languages, read
/// through `L10n.matchLanguage` (`fil` → `tl`, `zh-TW` → `zh-Hant`, …). Every
/// surface (app, menu bar, widgets, Live Activity, watch, Siri, reminders,
/// Woodstock) passes it to the engine as `lang` at the time it builds the
/// words; the engine itself never reads it, so tests and fixtures stay `en`
/// unless they say otherwise.
///
/// Each target's bundle (app, widget extension, watch app) must declare the
/// same localizations (es, zh-Hant, zh-Hans, tl, vi): a bundle that lists
/// only `en` gets `en` back as its pick, and that pick comes first here.
public enum EngineLanguage {
    /// The language for a bundle's chosen localization and the preferred list.
    public static func resolve(localizations: [String], preferred: [String]) -> String {
        L10n.matchLanguage(Array(localizations.prefix(1)) + preferred)
    }

    /// This process's language, read now (a per-app language change restarts the app).
    public static var current: String {
        resolve(localizations: Bundle.main.preferredLocalizations, preferred: Locale.preferredLanguages)
    }
}
