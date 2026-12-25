import Foundation

// The engine's language input (docs/localization.md, "Engine strings"). Every
// rider-facing string the engine builds comes from one template in the
// catalog (service/fixtures/strings/<lang>.json, generated into
// EngineCatalog.swift), never from the platform's locale data. A port of the
// TypeScript reference, web/src/lib/engine/i18n.ts: the same templates, filled
// by the same rules, so the three engines say the same words.
//
// A language is its catalog id (`en`, `es`, `zh-Hant`, `zh-Hans`, `tl`, `vi`);
// every engine function that words something takes a trailing `lang`
// defaulting to `en`, so English callers and fixtures are unchanged.

/// The engine's text, filled from the catalog.
public enum L10n {
    /// The catalog's languages, in selector order.
    public static var languages: [String] { engineLanguages }

    /// The engine's templates, with the app pack's words laid over them.
    static let words = AppContent.pack.map { lay($0.text, over: engineCatalog) } ?? engineCatalog

    /// `catalog` with other templates laid over it. One is left out unless `tr` can fill it with what it gives
    /// the template it replaces; a new key takes no values.
    /// Flow: docs/flows/app-content.md#lay-the-words-over-the-built-in-ones
    static func lay(_ text: [String: [String: String]], over catalog: [String: [String: String]]) -> [String: [String: String]] {
        var out = catalog
        for (lang, templates) in text {
            guard let table = catalog[lang] else { continue }
            for (key, template) in templates where !key.hasPrefix("@") {
                guard let parts = parts(template), parts.names == (table[key].map { Self.parts($0)?.names } ?? []),
                    parts.forms.allSatisfy({ table["@\($0).one"] != nil && table["@\($0).other"] != nil })
                else { continue }
                out[lang]?[key] = template
            }
        }
        return out
    }

    /// The placeholder and form names a template uses; nil with a brace that is neither.
    private static func parts(_ template: String) -> (names: Set<String>, forms: Set<String>)? {
        let placeholder = /\{([A-Za-z][A-Za-z0-9]*)(?:\|([A-Za-z][A-Za-z0-9]*))?\}/
        guard !template.replacing(placeholder, with: "").contains(where: { $0 == "{" || $0 == "}" }) else { return nil }
        let found = template.matches(of: placeholder)
        return (Set(found.map { String($0.output.1) }), Set(found.compactMap { $0.output.2.map(String.init) }))
    }

    /// Whether `tr` can fill the template `key` with no more than `values`.
    static func fits(_ key: String, _ lang: String, values: Set<String> = []) -> Bool {
        words[lang]?[key].flatMap(parts)?.names.isSubset(of: values) ?? false
    }

    /// Each language's name in its own words (`Español`).
    public static func name(_ lang: String) -> String { engineLanguageNames[lang] ?? lang }

    public static func isLanguage(_ s: String) -> Bool { engineCatalog[s] != nil }

    /// Why a template couldn't be filled. The catalog's build check makes each
    /// one a bug, never a rider's text.
    public enum Failure: Error, Equatable {
        case noKey(String, lang: String)
        case noValue(String, key: String)
        case noForm(String, lang: String)
    }

    /// The plural form a value takes: `one` when its first run of ASCII
    /// digits is the whole number 1 (`1`, `1:20`, `01:20`, `下午1:20`) and is
    /// not followed by `.digit`, `other` otherwise (`0`, `2`, `1.5`, `12:05`,
    /// no digits).
    public static func formIndex(_ value: String) -> String {
        let u = Array(value.utf8)
        func digit(_ c: UInt8) -> Bool { c >= 48 && c <= 57 }
        guard let start = u.firstIndex(where: digit) else { return "other" }
        var end = start
        while end < u.count, digit(u[end]) { end += 1 }
        if end + 1 < u.count, u[end] == UInt8(ascii: "."), digit(u[end + 1]) { return "other" }
        // The number's value is 1: any leading zeros, then a single 1.
        let run = u[start..<end].drop { $0 == UInt8(ascii: "0") }
        return run.count == 1 && run.first == UInt8(ascii: "1") ? "one" : "other"
    }

    /// The template `key` in `lang`, filled; throws on a missing key,
    /// placeholder value or form (TypeScript's `tr`).
    public static func lookup(_ lang: String, _ key: String, _ params: [String: String] = [:]) throws -> String {
        guard let template = words[lang]?[key] else { throw Failure.noKey(key, lang: lang) }
        return try fillChecked(lang, template, params, key: key)
    }

    /// The template `key` in `lang`, filled: `{name}` takes `params[name]`,
    /// and `{name|form}` the language's form `form` for that value
    /// (`formIndex`).
    ///
    /// TypeScript throws on a missing key, placeholder or form. Here that is
    /// an `assertionFailure` (tests and debug builds stop), and a release
    /// build never crashes a rider's screen: it falls back to the English
    /// template, then to the key itself. `make fixtures` refuses a catalog
    /// that could take that path.
    public static func tr(_ lang: String, _ key: String, _ params: [String: String] = [:]) -> String {
        do {
            return try lookup(lang, key, params)
        } catch {
            assertionFailure("engine string: \(error)")
            if lang != "en", let english = try? lookup("en", key, params) { return english }
            return key
        }
    }

    /// Fills a template kept outside the catalog by the catalog's rules,
    /// with `lang`'s forms (TypeScript's `fill`). Never throws: a missing
    /// value or form asserts and leaves that placeholder empty.
    public static func fill(_ lang: String, _ template: String, _ params: [String: String] = [:]) -> String {
        do {
            return try fillChecked(lang, template, params, key: template)
        } catch {
            assertionFailure("engine template: \(error)")
            return (try? fillChecked(lang, template, params, key: template, lenient: true)) ?? template
        }
    }

    static func fillChecked(
        _ lang: String, _ template: String, _ params: [String: String], key: String, lenient: Bool = false
    ) throws -> String {
        let table = words[lang] ?? [:]
        let s = Array(template.unicodeScalars)
        func ident(_ i: Int) -> Int? {
            // `[A-Za-z][A-Za-z0-9]*` from i; the index after it, or nil.
            guard i < s.count, isLetter(s[i]) else { return nil }
            var j = i + 1
            while j < s.count, isLetter(s[j]) || isDigit(s[j]) { j += 1 }
            return j
        }
        var out = String.UnicodeScalarView()
        var i = 0
        while i < s.count {
            if s[i] == "{", let nameEnd = ident(i + 1) {
                let name = String(String.UnicodeScalarView(s[(i + 1)..<nameEnd]))
                var form: String?
                var close = nameEnd
                if close < s.count, s[close] == "|", let formEnd = ident(close + 1) {
                    form = String(String.UnicodeScalarView(s[(close + 1)..<formEnd]))
                    close = formEnd
                }
                if close < s.count, s[close] == "}" {
                    let word: String
                    if let v = params[name] {
                        if let form {
                            if let w = table["@\(form).\(formIndex(v))"] {
                                word = w
                            } else if lenient {
                                word = ""
                            } else {
                                throw Failure.noForm(form, lang: lang)
                            }
                        } else {
                            word = v
                        }
                    } else if lenient {
                        word = ""
                    } else {
                        throw Failure.noValue(name, key: key)
                    }
                    out.append(contentsOf: word.unicodeScalars)
                    i = close + 1
                    continue
                }
            }
            out.append(s[i])
            i += 1
        }
        return String(out)
    }

    private static func isLetter(_ c: Unicode.Scalar) -> Bool { (c >= "A" && c <= "Z") || (c >= "a" && c <= "z") }
    private static func isDigit(_ c: Unicode.Scalar) -> Bool { c >= "0" && c <= "9" }

    /// The first supported language among the rider's preferred ones
    /// (docs/localization.md, "Matching"): `zh-TW`, `zh-HK`, `zh-MO` and any
    /// `zh-Hant…` → `zh-Hant`; any other `zh…` → `zh-Hans`; `fil…`, `tl…` →
    /// `tl`; `es…` → `es`; `vi…` → `vi`; `en…` → `en`. None: `en`.
    public static func matchLanguage(_ preferred: [String]) -> String {
        for raw in preferred {
            let tag = raw.lowercased().replacingOccurrences(of: "_", with: "-")
            let parts = tag.split(separator: "-", omittingEmptySubsequences: false).map(String.init)
            guard let primary = parts.first else { continue }
            let rest = parts.dropFirst()
            if primary == "zh" {
                if !rest.contains("hans") && (rest.contains("hant") || rest.contains(where: { $0 == "tw" || $0 == "hk" || $0 == "mo" })) {
                    return "zh-Hant"
                }
                return "zh-Hans"
            }
            if primary == "fil" || primary == "tl" { return "tl" }
            if primary == "es" { return "es" }
            if primary == "vi" { return "vi" }
            if primary == "en" { return "en" }
        }
        return "en"
    }

    /// The vehicle word a phrase is built on: the ferry, or Woodstock's shuttle.
    public enum Noun: String, Sendable { case ferry, shuttle }

    /// `ferry` unless the word is `shuttle` (TypeScript's `nounOf`).
    public static func noun(_ word: String) -> Noun { word == "shuttle" ? .shuttle : .ferry }

    /// The shown or heard name of a boat (TypeScript's `VehicleForm`):
    /// `time`, `5:20 ferry`, the label inside a line (Spanish `inicio de viaje a las 5:20`);
    /// `timeStart`, the label when it starts a line (Spanish `Inicio de viaje a las 5:20`);
    /// `timeSubject`, the shown name as the subject that starts a note
    /// (`5:20 ferry skips this stop`; Spanish `El ferry de las 5:20 no para aquí`);
    /// `theTime`, `the 5:20 ferry`; `theTimeStart`, `The 5:20 ferry` (heard sentences).
    public enum VehicleForm: String, Sendable { case time, timeStart, timeSubject, theTime, theTimeStart }

    public static func vehicle(_ lang: String, _ noun: Noun, _ form: VehicleForm, time: String) -> String {
        tr(lang, "\(noun.rawValue).\(form.rawValue)", ["time": time])
    }

    /// The spoken form of a ` · `-joined line: `, ` (`，` in Chinese).
    public static func said(_ lang: String, _ s: String) -> String {
        s.replacingOccurrences(of: " · ", with: tr(lang, "punct.spokenSeparator"))
    }

    /// `Gate G`, shown and heard. Pinned by gates/cases.json `labels`.
    public static func gateLabel(_ gate: String, lang: String = "en") -> String { tr(lang, "boardingGate", ["gate": gate]) }

    /// A line about one boat, ending with the gate it boards at: `Leave here
    /// by 5:00 · 5:20 ferry · Gate G`. The line as it is where the terminal
    /// has no gates.
    /// Flow: docs/flows/answer.md#name-the-gate
    public static func afterGate(_ lang: String, _ text: String, _ gate: String?) -> String {
        gate.map { tr(lang, "boardingGate.after", ["text": text, "gate": gateLabel($0, lang: lang)]) } ?? text
    }

    /// Sentences joined and ended as the language does (`. ` and `.`; `。` in
    /// Chinese). A sentence that already ends with the mark (Spanish
    /// `5:20 p. m.`) takes no second one.
    public static func sentences(_ lang: String, _ parts: [String]) -> String {
        let join = tr(lang, "punct.sentenceJoin")
        let end = tr(lang, "punct.sentenceEnd")
        let rest = join.hasPrefix(end) ? String(join.dropFirst(end.count)) : join
        var out = ""
        for (i, p) in parts.enumerated() {
            let ends = U16.ends(p, end)
            if i == parts.count - 1 {
                out += p + (ends ? "" : end)
            } else {
                out += p + (ends ? rest : join)
            }
        }
        return out
    }

    /// The first sentence of spoken text, without its own mark: everything
    /// before the first sentence join whose mark isn't inside the language's
    /// day period (`a. m.`). A join right after a whole day period ends the
    /// sentence there, and the period keeps its mark (`Sal a las 6:50 a. m.`).
    public static func firstSentence(_ lang: String, _ spoken: String) -> String {
        let join = Array(tr(lang, "punct.sentenceJoin").utf16)
        let end = Array(tr(lang, "punct.sentenceEnd").utf16)
        let s = Array(spoken.utf16)
        let periods = [tr(lang, "time.am"), tr(lang, "time.pm")].map { Array($0.utf16) }.filter { U16.index(of: end, in: $0) != nil }
        var at = U16.index(of: join, in: s)
        while let i = at {
            let head = Array(s[0..<min(s.count, i + end.count)])
            if periods.contains(where: { U16.hasSuffix(head, $0) }) { return U16.string(head) }
            let inside = periods.contains { p in
                for k in 0..<p.count where U16.hasPrefix(p, end, at: k) && U16.hasPrefix(s, p, at: max(0, i - k)) { return true }
                return false
            }
            if !inside { return U16.string(Array(s[0..<i])) }
            at = U16.index(of: join, in: s, from: i + 1)
        }
        if U16.hasSuffix(s, end), !periods.contains(where: { U16.hasSuffix(s, $0) }) {
            return U16.string(Array(s[0..<(s.count - end.count)]))
        }
        return spoken
    }

    /// `A`, `A and B`, `A, B and C`.
    public static func listOf(_ lang: String, _ items: [String]) -> String {
        guard items.count > 1, let last = items.last else { return items.first ?? "" }
        return tr(lang, "list.and", ["list": items.dropLast().joined(separator: tr(lang, "list.separator")), "last": last])
    }
}

/// UTF-16 string pieces, so the sentence rules index text exactly as the
/// TypeScript reference does.
enum U16 {
    static func string(_ a: [UInt16]) -> String { String(decoding: a, as: UTF16.self) }
    static func ends(_ s: String, _ suffix: String) -> Bool { hasSuffix(Array(s.utf16), Array(suffix.utf16)) }
    /// `s` without `suffix` (which it ends with).
    static func dropLast(_ s: String, _ suffix: String) -> String {
        let a = Array(s.utf16)
        return string(Array(a[0..<(a.count - min(a.count, suffix.utf16.count))]))
    }
    static func hasSuffix(_ s: [UInt16], _ p: [UInt16]) -> Bool { p.count <= s.count && Array(s[(s.count - p.count)...]) == p }
    static func hasPrefix(_ s: [UInt16], _ p: [UInt16], at: Int) -> Bool {
        at >= 0 && at + p.count <= s.count && Array(s[at..<(at + p.count)]) == p
    }
    static func index(of needle: [UInt16], in s: [UInt16], from: Int = 0) -> Int? {
        guard !needle.isEmpty else { return from <= s.count ? from : nil }
        var i = max(0, from)
        while i + needle.count <= s.count {
            if hasPrefix(s, needle, at: i) { return i }
            i += 1
        }
        return nil
    }
}
