import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/l10n/cases.json: the engine's text in each language, plus
// the catalog's own rules (docs/localization.md). A port of
// web/test/l10n.test.ts; every case reuses an English fixture's input and adds
// `lang`.

enum L10nFixture {
    nonisolated(unsafe) static let doc = Fixtures.json("l10n/cases.json")
    static let pt = "America/Los_Angeles"

    static func section(_ name: String) -> [String: Any] { doc[name] as! [String: Any] }
    static func cases(_ name: String) -> [[String: Any]] { section(name)["cases"] as! [[String: Any]] }
    static func labels(_ name: String) -> [[String: Any]] { section("labels")[name] as! [[String: Any]] }
    static func style(_ c: [String: Any]) -> ClockStyle { ClockStyle(rawValue: c["clock"] as! String)! }

    /// A JSON list of strings and nulls.
    static func strings(_ any: Any?) -> [String?] { (any as! [Any]).map { $0 as? String } }

    static func line(_ any: Any?) -> LiveLine? {
        guard let o = any as? [String: Any] else { return nil }
        return LiveLine(o["text"] as! String, o["spoken"] as? String)
    }
}

/// One case of a section, by its index (names repeat across languages and clocks).
struct L10nCase: CustomTestStringConvertible, Sendable {
    let section: String
    let index: Int
    let name: String
    var testDescription: String { name }

    static func all(_ section: String, _ name: ([String: Any]) -> String) -> [Self] {
        L10nFixture.cases(section).enumerated().map { Self(section: section, index: $0.offset, name: name($0.element)) }
    }

    var input: [String: Any] { L10nFixture.cases(section)[index] }
}

@Suite("Localized engine text (l10n/cases.json)")
struct L10nFixtureTests {
    @Test func listsTheCatalogsLanguages() {
        #expect(L10nFixture.doc["languages"] as! [String] == L10n.languages)
    }

    // MARK: Answers

    @Test(arguments: L10nCase.all("answers") { $0["id"] as! String })
    func answer(_ lc: L10nCase) throws {
        let c = lc.input
        let lang = c["lang"] as! String
        let style = L10nFixture.style(c)
        let sc = Fixtures.json("scenarios/\(c["scenario"] as! String).json")
        let board = Fixtures.decode(DepartureBoard.self, sc["board"]!)
        let plan = Fixtures.scenarioPlan(sc)
        let now = try #require(Fixtures.date(sc["now"]))
        let here = Fixtures.here(sc["here"])
        let a = Engine.answer(
            board: board, now: now, plan: plan, here: here, deviceTimeZone: sc["deviceTimeZone"] as! String, style: style, lang: lang)
        let e = c["expect"] as! [String: Any]

        #expect(a.state.rawValue == (sc["expect"] as! [String: Any])["state"] as! String)
        let t = e["text"] as! [String: Any]
        #expect(a.text.headline == t["headline"] as! String)
        #expect(a.text.detail == t["detail"] as! String)
        #expect(a.text.next == t["next"] as? String)
        #expect(a.text.notes == t["notes"] as! [String])
        #expect(a.text.zoneNote == t["zoneNote"] as? String)
        if let spoken = e["spoken"] as? String { #expect(a.spoken == spoken) }
        if let f = e["footnote"] as? [String: Any] {
            #expect(a.footnote.map(\.text) == L10nFixture.strings(f["text"]))
            #expect(a.footnote.map(\.spoken) == L10nFixture.strings(f["spoken"]))
        }
        if let r = e["row"] as? [String: Any] {
            let row = try #require(Engine.rows(board: board, now: now, plan: plan, here: here, style: style, lang: lang).first)
            #expect(row.text == r["status"] as! String)
            #expect(row.spoken == r["spoken"] as! String)
            #expect(row.arrival == r["arrival"] as? String)
            #expect(row.arrivalSpoken == r["arrivalSpoken"] as? String)
        }
    }

    @Test(arguments: L10nCase.all("glance") { "\($0["scenario"] as! String) \($0["lang"] as! String)" })
    func glance(_ lc: L10nCase) throws {
        let c = lc.input
        let lang = c["lang"] as! String
        let sc = Fixtures.json("scenarios/\(c["scenario"] as! String).json")
        for style in ClockStyle.allCases {
            let a = Engine.answer(
                board: Fixtures.decode(DepartureBoard.self, sc["board"]!), now: try #require(Fixtures.date(sc["now"])),
                plan: Fixtures.scenarioPlan(sc), deviceTimeZone: sc["deviceTimeZone"] as! String, style: style, lang: lang)
            GlanceFixtureTests.check(a, style, lang: lang, (c["expect"] as! [String: [String: Any]])[style.rawValue]!)
        }
    }

    // MARK: Labels

    @Test func fullTime() {
        for c in L10nFixture.labels("fullTime") {
            let at = Fixtures.date(c["at"])!
            let e = c["expect"] as! [String: String]
            for style in ClockStyle.allCases {
                #expect(WBTime.full(at, L10nFixture.pt, style, lang: c["lang"] as! String) == e[style.rawValue], "\(c)")
            }
        }
    }

    @Test func absoluteDate() {
        for c in L10nFixture.labels("absoluteDate") {
            #expect(WBTime.absoluteDate(c["date"] as! String, lang: c["lang"] as! String) == c["expect"] as! String, "\(c)")
        }
    }

    @Test func dayLabel() {
        for c in L10nFixture.labels("dayLabel") {
            #expect(
                WBTime.dayLabel(c["date"] as! String, today: c["today"] as! String, lang: c["lang"] as! String)
                    == c["expect"] as! String, "\(c)")
        }
    }

    @Test func dateLines() {
        for c in L10nFixture.labels("dateLines") {
            let got = Labels.dateLine(
                date: c["date"] as! String, status: DateStatus(rawValue: c["status"] as! String)!, today: c["today"] as! String,
                lang: c["lang"] as! String)
            #expect(got == c["expect"] as? String, "\(c)")
        }
    }

    @Test func alternatives() {
        for c in L10nFixture.labels("alternatives") {
            let e = c["expect"] as! [String: String]
            for style in ClockStyle.allCases {
                let got = Labels.alternative(
                    departure: Fixtures.date(c["departure"])!, now: Fixtures.date(c["now"])!, timeZone: c["timeZone"] as! String,
                    style: style, lang: c["lang"] as! String)
                #expect(got == e[style.rawValue], "\(c)")
            }
        }
    }

    @Test func reminderLines() {
        for c in L10nFixture.labels("reminderLines") {
            let e = c["expect"] as! [String: String]
            for style in ClockStyle.allCases {
                let got = ReminderPlanner.line(
                    from: c["from"] as! String, to: c["to"] as! String, departure: Fixtures.date(c["departure"])!,
                    fireAt: Fixtures.date(c["fireAt"])!, timeZone: L10nFixture.pt, style: style, lang: c["lang"] as! String)
                #expect(got == e[style.rawValue], "\(c)")
            }
        }
    }

    /// The apps' own words with `{time|art}`, filled by the engine (never a hard-coded `las`).
    @Test func fill() {
        for c in L10nFixture.labels("fill") {
            let got = L10n.fill(c["lang"] as! String, c["template"] as! String, c["params"] as! [String: String])
            #expect(got == c["expect"] as? String, "\(c)")
        }
    }

    // MARK: Reminders

    @Test(arguments: L10nCase.all("reminders") { "\($0["case"] as! String) \($0["lang"] as! String) [\($0["clock"] as! String)]" })
    func reminder(_ lc: L10nCase) throws {
        let c = lc.input
        let r = (Fixtures.json("reminders/cases.json")["cases"] as! [[String: Any]]).first { $0["id"] as! String == c["case"] as! String }!
        let plan = r["plan"] as! [String: Any]
        let out = ReminderPlanner.plan(
            board: Fixtures.decode(DepartureBoard.self, r["board"]!), sailingId: r["sailingId"] as! String,
            now: try #require(Fixtures.date(r["now"])), accessMinutes: plan["accessMinutes"] as! Int,
            marginMinutes: plan["marginMinutes"] as! Int, sound: ReminderSound(rawValue: r["sound"] as! String)!,
            style: L10nFixture.style(c), lang: c["lang"] as! String)
        let e = c["expect"] as! [String: Any]
        #expect(out.text.title == e["title"] as? String)
        #expect(out.text.body == e["body"] as? String)
        #expect(out.text.confirmation == e["confirmation"] as? String)
        #expect(out.text.summary == e["summary"] as? String)
        #expect(out.text.message == e["message"] as? String)
    }

    // MARK: Live Activity

    @Test(arguments: L10nCase.all("live") { "\($0["case"] as! String) \($0["lang"] as! String) [\($0["clock"] as! String)]" })
    func live(_ lc: L10nCase) throws {
        let c = lc.input
        let style = L10nFixture.style(c)
        let src = LiveFixture.cases(c["group"] as! String).first { $0["id"] as! String == c["case"] as! String }!
        let i = src["input"] as! [String: Any]
        let board = (i["board"] as? String).map {
            Fixtures.decode(DepartureBoard.self, (LiveFixture.doc["boards"] as! [String: Any])[$0]!)
        }
        let st = LiveFixture.project(i["settings"]!, style.rawValue) as! [String: Any]
        let plan = st["plan"] as! [String: Any]
        let settings = LiveSettings(
            accessMinutes: plan["accessMinutes"] as! Int, marginMinutes: plan["marginMinutes"] as! Int,
            mode: TravelMode(rawValue: plan["mode"] as! String)!, pace: st["pace"] as! String,
            variant: LiveVariant(rawValue: st["variant"] as! String)!, noun: st["noun"] as! String,
            deviceZone: st["deviceZone"] as! String, style: style, lang: c["lang"] as! String)
        let alert = (i["alert"] as? [String: Any]).map {
            LiveAlert(
                sailingId: $0["sailingId"] as! String, fireAt: Fixtures.date($0["fireAt"])!,
                leadMinutes: $0["leadMinutes"] as? Int ?? 0, accessMinutes: $0["accessMinutes"] as! Int,
                marginMinutes: $0["marginMinutes"] as! Int)
        }
        let seen = ((i["memory"] as! [String: Any])["cannotSeen"] as? [String: Any]).map {
            LiveMemory.Seen(sailingId: $0["sailingId"] as! String, observedAt: Fixtures.date($0["observedAt"])!)
        }
        let out = LiveContent.make(
            board: board, follow: LiveFixture.followIn(i["follow"] as! [String: Any]), now: try #require(Fixtures.date(i["now"])),
            settings: settings, alert: alert, here: LiveFixture.here(i["here"]), memory: LiveMemory(cannotSeen: seen))
        let k = try #require(out.content).face
        let e = c["expect"] as! [String: Any]
        #expect(Self.plain(k.ferry) == L10nFixture.line(e["ferry"]).map(Self.plain))
        #expect(Self.plain(k.route) == L10nFixture.line(e["route"]).map(Self.plain))
        let lead: LiveLine? =
            switch k.big {
            case .lead(let l, _): l
            case .headline: nil
            }
        #expect(lead.map(Self.plain) == L10nFixture.line(e["lead"]).map(Self.plain))
        #expect(k.arrival.map { Self.plain($0.line) } == L10nFixture.line(e["arrival"]).map(Self.plain))
        let lines = (e["lines"] as! [Any]).map { L10nFixture.line($0).map(Self.plain) }
        #expect(k.lines.map { $0.map(Self.plain) } == lines)
        if let spoken = e["spoken"] as? String { #expect(k.spoken == spoken) }
    }

    /// A line's words only (its timer and plain form are the English case's own).
    static func plain(_ l: LiveLine) -> [String] { [l.text, l.spoken] }

    // MARK: Pace

    @Test func pace() {
        for c in L10nFixture.cases("pace") {
            let band = c["band"] as! [String: Any]
            let got = Pace.paceEffect(
                band: PaceMinutes(hiMinutes: band["hiMinutes"] as! Int, floorMinutes: band["floorMinutes"] as? Int ?? 0),
                pace: c["pace"] as! String, lang: c["lang"] as! String)
            let e = c["expect"] as? [String: String]
            #expect(got?.text == e?["text"], "\(c)")
            #expect(got?.spoken == e?["spoken"], "\(c)")
        }
    }
}

@Suite("The catalog")
struct CatalogTests {
    @Test func picksOneOnlyForExactlyOne() {
        #expect(L10n.formIndex("1") == "one")
        #expect(L10n.formIndex("1:20") == "one")
        #expect(L10n.formIndex("01:20") == "one")
        #expect(L10n.formIndex("11") == "other")
        #expect(L10n.formIndex("1.5") == "other")
        #expect(L10n.formIndex("13:20") == "other")
        #expect(L10n.formIndex("0") == "other")
    }

    /// `lookup` throws where TypeScript's `tr` does; `tr` asserts instead (see I18n.swift).
    @Test func refusesAnUnknownKeyOrAMissingPlaceholder() {
        #expect(throws: L10n.Failure.self) { try L10n.lookup("es", "no.such.key") }
        #expect(throws: L10n.Failure.self) { try L10n.lookup("es", "answer.leaveInMin") }
    }

    @Test func matchesTheRidersPreferredLanguages() {
        #expect(L10n.matchLanguage(["es-MX", "en-US"]) == "es")
        #expect(L10n.matchLanguage(["zh-TW"]) == "zh-Hant")
        #expect(L10n.matchLanguage(["zh-HK"]) == "zh-Hant")
        #expect(L10n.matchLanguage(["zh-Hant-US"]) == "zh-Hant")
        #expect(L10n.matchLanguage(["zh-CN"]) == "zh-Hans")
        #expect(L10n.matchLanguage(["zh"]) == "zh-Hans")
        #expect(L10n.matchLanguage(["fil-PH"]) == "tl")
        #expect(L10n.matchLanguage(["tl"]) == "tl")
        #expect(L10n.matchLanguage(["vi-VN"]) == "vi")
        #expect(L10n.matchLanguage(["fr-FR", "vi"]) == "vi")
        #expect(L10n.matchLanguage(["fr-FR"]) == "en")
        #expect(L10n.matchLanguage([]) == "en")
    }

    /// The bundle's chosen localization first (the per-app language), then the system's list.
    @Test func resolvesTheDevicesLanguage() {
        #expect(EngineLanguage.resolve(localizations: ["fil"], preferred: ["en-US"]) == "tl")
        #expect(EngineLanguage.resolve(localizations: ["zh-Hant"], preferred: ["es-MX"]) == "zh-Hant")
        #expect(EngineLanguage.resolve(localizations: ["en"], preferred: ["vi-VN"]) == "en")
        #expect(EngineLanguage.resolve(localizations: [], preferred: ["vi-VN"]) == "vi")
        #expect(EngineLanguage.resolve(localizations: [], preferred: []) == "en")
    }

    @Test func keepsTheEnglishConstantsEqualToTheEnCatalog() {
        #expect(
            Advisories.labels("en")
                == Advisories.FixedWords(
                    moreLink: Advisories.moreLink, dismiss: Advisories.dismiss, listTitle: Advisories.listTitle,
                    noServiceGlyph: Advisories.noServiceGlyph))
        #expect(Connections.connectionsNote("en") == Connections.note)
        let wave = TrackConstants.waveMotionWords("en")
        #expect(wave.label == TrackConstants.waveMotionLabel && wave.footer == TrackConstants.waveMotionFooter)
        #expect(
            Voice.sentences("en")
                == Voice.Sentences(
                    demo: Voice.demo, sailingGone: Voice.sailingGone, noAlert: Voice.noAlert, terminalGone: Voice.terminalGone,
                    whichWay: Voice.whichWay))
        #expect(Pace.paceSteps("en") == Pace.steps)
        #expect(Pace.gettingThereChoices("en") == Pace.gettingThere)
    }

    /// Every language has every template key English has. Plural word forms
    /// (`@minute.one`, `@minuto.one`) are each language's own words.
    @Test func everyLanguageHasEveryKey() {
        func templates(_ lang: String) -> Set<String> { Set(engineCatalog[lang]!.keys.filter { !$0.hasPrefix("@") }) }
        let en = templates("en")
        for lang in L10n.languages { #expect(templates(lang).isSuperset(of: en), "\(lang)") }
    }
}
