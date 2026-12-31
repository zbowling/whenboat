import Testing

@testable import WhenBoatKit

/// `Trips WhenBoat remembers` in another language (docs/localization.md):
/// the list's own words come from the app's String Catalog
/// (`TripMemoryWords`), and everything else from the engine catalog, never
/// an English joiner.
struct TripMemoryTextTests {
    /// Another language: the list's words are the app's (here a Spanish set,
    /// as the app's String Catalog gives them), and the times, the way there,
    /// the spoken route and the dates are the engine's, never an English `to`.
    @Test func theMemoryListSpeaksTheAppsLanguage() {
        let entry = TripEntry(
            date: "2026-12-07", near: TripWiring.home, from: TripWiring.home, to: TripWiring.work, firstAt: 405, lastAt: 420, boatAt: nil,
            picked: true, guessed: false, est: TripEstimate(mode: .walk, hi: 12, floor: 12), seeded: false)
        var es = TripMemoryWords()
        es.lang = "es"
        es.today = "Hoy"
        es.yesterday = "Ayer"
        es.span = { "\($0) a \($1)" }
        es.nearest = { "más cerca de \($0)" }
        es.away = { "a \($0) min (\($1))" }
        es.awaySpoken = { "a \($0) minutos (\($1))" }
        es.picked = "lo elegiste tú"
        let name = { (id: String) in id == TripWiring.home ? "Seaplane" : "Ferry Building" }
        let row = TripMemoryText.row(entry, index: 0, name: name, appName: "WhenBoat", timeZone: TripWiring.zone, style: .h12, words: es)
        #expect(row.detail == "6:45 a 7:00 a. m. · más cerca de Seaplane · a 12 min (a pie)", "\(row.detail)")
        #expect(
            row.spoken == "Seaplane a Ferry Building, 6:45 a 7:00 a. m., más cerca de Seaplane, a 12 minutos (a pie), lo elegiste tú.",
            "\(row.spoken)")
        #expect(TripMemoryText.heading("2026-12-09", today: "2026-12-09", words: es) == "Hoy")
        #expect(TripMemoryText.heading("2026-12-08", today: "2026-12-09", words: es) == "Ayer")
        #expect(TripMemoryText.heading("2026-12-07", today: "2026-12-09", words: es) == "lun 7 dic")
        // English stays US English.
        #expect(TripMemoryText.heading("2026-12-07", today: "2026-12-09") == "Monday, December 7")
    }

    /// A row is heard with the language's own punctuation.
    @Test func chineseHasItsOwnPunctuation() {
        let entry = TripEntry(
            date: "2026-12-07", near: nil, from: TripWiring.home, to: TripWiring.work, firstAt: 1005, lastAt: 1005, boatAt: nil,
            picked: true, guessed: false, est: nil, seeded: false)
        var zh = TripMemoryWords()
        zh.lang = "zh-Hant"
        zh.around = { "約 \($0)" }
        zh.picked = "你選的"
        zh.pickAt = { "你在 \($0) 選的" }
        zh.pickKept = "保留 2 小時"
        let name = { (id: String) in id == TripWiring.home ? "Seaplane" : "Ferry Building" }
        let row = TripMemoryText.row(entry, index: 0, name: name, appName: "WhenBoat", timeZone: TripWiring.zone, style: .h24, words: zh)
        #expect(row.spoken == "Seaplane 到 Ferry Building，約 16:45，你選的。", "\(row.spoken)")
        let pick = TripPick(from: TripWiring.home, to: TripWiring.work, setAt: TripWiring.evening, lastShownAt: TripWiring.evening, at: [])
        let kept = TripMemoryText.pickRow(pick, name: name, timeZone: TripWiring.zone, style: .h24, words: zh)
        #expect(kept.spoken == "Seaplane 到 Ferry Building，你在 16:48 選的，保留 2 小時。", "\(kept.spoken)")
    }
}
