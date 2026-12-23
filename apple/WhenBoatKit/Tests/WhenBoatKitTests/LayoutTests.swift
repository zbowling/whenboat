import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

/// Layout of engine strings joined by ` · ` (the detail, the route label,
/// the footnote): a wrapped line never starts or ends with the dot, and the
/// text is the engine's with only no-break spaces added.
@Suite("Dot-separated layout")
struct DotSeparatedLayoutTests {
    @Test func offersOneLineThenBreaksAtDotsThenOnePartPerLine() {
        #expect(DotSeparatedText.layouts(2) == [[0..<2], [0..<1, 1..<2]])
        // Fewest lines first; for two lines, the fuller first line first (greedy).
        #expect(DotSeparatedText.layouts(3) == [[0..<3], [0..<2, 2..<3], [0..<1, 1..<3], [0..<1, 1..<2, 2..<3]])
        #expect(DotSeparatedText.layouts(4).count == 8)
        #expect(DotSeparatedText.layouts(4).last == [0..<1, 1..<2, 2..<3, 3..<4])
        // The footnote with a band label, the attribution and both demo markers.
        #expect(DotSeparatedText.layouts(6).count == 32)
        #expect(DotSeparatedText.layouts(6).first == [0..<6])
    }

    @Test func keepsTimesAndDurationsTogether() {
        let nbsp = "\u{00A0}"
        #expect(DotSeparatedText.keepingTogether("Next: tomorrow 6:55 AM ferry") == "Next: tomorrow 6:55\(nbsp)AM ferry")
        #expect(DotSeparatedText.keepingTogether("15 min travel + 5 min margin") == "15\(nbsp)min travel + 5\(nbsp)min margin")
        #expect(DotSeparatedText.keepingTogether("Leave here in 1 hr 15 min") == "Leave here in 1\(nbsp)hr 15\(nbsp)min")
        // A row's arrival: the word stays with its time, in both clocks.
        #expect(DotSeparatedText.keepingTogether("Gate G") == "Gate\(nbsp)G")
        #expect(DotSeparatedText.keepingTogether("arrives 5:45") == "arrives\(nbsp)5:45")
        #expect(DotSeparatedText.keepingTogether("arrives 17:45") == "arrives\(nbsp)17:45")
        #expect(DotSeparatedText.keepingTogether("arrives 5:45 PM") == "arrives\(nbsp)5:45\(nbsp)PM")
        #expect(DotSeparatedText.keepingTogether("The ferry arrives soon") == "The ferry arrives soon")
        // Words that merely start like a unit are left alone.
        #expect(DotSeparatedText.keepingTogether("3 minutes, 2 PMs") == "3 minutes, 2 PMs")
    }

    /// A number keeps its unit in every language the apps speak, never `31` /
    /// `分鐘` across lines.
    /// Chinese units also hold together inside (a word joiner), since a line
    /// may break between any two ideographs.
    @Test func keepsANumberWithItsUnitInEveryLanguage() {
        let nbsp = "\u{00A0}"
        let wj = "\u{2060}"
        #expect(DotSeparatedText.keepingTogether("到 Alameda Landing 的時間：31 分鐘") == "到 Alameda Landing 的時間：31\(nbsp)分\(wj)鐘")
        #expect(DotSeparatedText.keepingTogether("登船缓冲：2 分钟") == "登船缓冲：2\(nbsp)分\(wj)钟")
        #expect(DotSeparatedText.keepingTogether("交通 1 小時 5 分鐘後開船") == "交通 1\(nbsp)小\(wj)時 5\(nbsp)分\(wj)鐘後開船")
        #expect(DotSeparatedText.keepingTogether("Trayecto a la terminal: 31 min") == "Trayecto a la terminal: 31\(nbsp)min")
        #expect(DotSeparatedText.keepingTogether("Sal de aquí en 1 h 5 min") == "Sal de aquí en 1\(nbsp)h 5\(nbsp)min")
        #expect(DotSeparatedText.keepingTogether("Thời gian đến bến: 31 phút") == "Thời gian đến bến: 31\(nbsp)phút")
        #expect(DotSeparatedText.keepingTogether("Rời đi sau 1 giờ") == "Rời đi sau 1\(nbsp)giờ")
        #expect(DotSeparatedText.keepingTogether("Umalis dito sa loob ng 1 oras") == "Umalis dito sa loob ng 1\(nbsp)oras")
        #expect(DotSeparatedText.keepingTogether("5 minuto bago") == "5\(nbsp)minuto bago")
        #expect(DotSeparatedText.keepingTogether("0.6 mi away · 3 km") == "0.6\(nbsp)mi away · 3\(nbsp)km")
        #expect(DotSeparatedText.keepingTogether("a las 5:20 p. m.") == "a las 5:20\(nbsp)p.\(nbsp)m.")
        #expect(DotSeparatedText.keepingTogether("lúc 5:20 CH") == "lúc 5:20\(nbsp)CH")
        // Words that start like a unit stay apart: `2 hours`, `3 miles`, `4 hombres`.
        #expect(DotSeparatedText.keepingTogether("2 hours, 3 miles, 4 hombres") == "2 hours, 3 miles, 4 hombres")
    }

    /// Every stepper in the apps lays its `… 31 min` label out through
    /// `keepingTogether`, so the number never leaves its unit on a line of
    /// its own (the reminder sheet's two, Arrive early in Settings).
    @Test func everyStepperKeepsItsNumberWithItsUnit() throws {
        let files = ["WhenBoat", "Woodstock", "Shared"].flatMap { HereSourceChecks.swiftFiles(under: $0) }
        var steppers = 0
        for rel in files {
            let code = HereSourceChecks.code(try HereSourceChecks.read(rel))
            var rest = code[...]
            while let r = rest.range(of: "Stepper(") {
                #expect(
                    rest[r.lowerBound...].prefix(160).contains("keepingTogether("),
                    "\(rel): a stepper's label keeps its number with its unit")
                steppers += 1
                rest = rest[r.upperBound...]
            }
        }
        #expect(steppers >= 3)
    }

    /// Every fixture detail splits into parts that join back to the engine's
    /// exact string once the no-break spaces are read as spaces.
    @Test(arguments: ScenarioCase.all)
    func roundTripsEveryFixtureDetail(_ c: ScenarioCase) {
        let sc = Fixtures.json("scenarios/\(c.id).json")
        let text = ((sc["expect"] as! [String: Any])["text"] as! [String: Any])[c.style.rawValue] as! [String: Any]
        for key in ["detail", "next"] {
            guard let s = text[key] as? String else { continue }
            let parts = s.components(separatedBy: DotSeparatedText.separator).map(DotSeparatedText.keepingTogether)
            let read = parts.joined(separator: DotSeparatedText.separator).replacingOccurrences(of: "\u{00A0}", with: " ")
            #expect(read.replacingOccurrences(of: "\u{2060}", with: "") == s)
        }
    }

    /// Rendered narrow, the detail breaks at the dot and doesn't draw it: the
    /// pixels are exactly those of the two parts stacked. (A plain `Text`
    /// wraps to two lines too, but leaves `·` at the end of the first.)
    @MainActor
    @Test func aNarrowDetailBreaksAtTheDotWithoutDrawingIt() throws {
        let detail = "Next: tomorrow 6:55 AM ferry · leave by 6:40 AM"
        let font = Font.custom("HelveticaNeue-Medium", fixedSize: 20)
        func pixels(_ view: some View, width: CGFloat) -> (Data?, CGSize) {
            let r = ImageRenderer(content: view.font(font).frame(width: width, alignment: .leading))
            r.scale = 2
            return (r.nsImage?.tiffRepresentation, r.nsImage?.size ?? .zero)
        }
        let parts = detail.components(separatedBy: " · ").map(DotSeparatedText.keepingTogether)
        let stacked = VStack(alignment: .leading, spacing: 0) { ForEach(parts, id: \.self) { Text($0) } }
        let (narrow, narrowSize) = pixels(DotSeparatedText(detail), width: 300)
        let (expected, _) = pixels(stacked, width: 300)
        #expect(narrow != nil && narrow == expected)
        let (_, wideSize) = pixels(DotSeparatedText(detail), width: 600)
        #expect(narrowSize.height > wideSize.height * 1.6, "one line when it fits (\(wideSize.height) → \(narrowSize.height))")
        let (plain, _) = pixels(Text(detail).fixedSize(horizontal: false, vertical: true), width: 300)
        #expect(plain != expected, "the plain text keeps the orphaned dot")
    }
}

/// At the largest accessibility sizes the panel reads number, detail, then
/// the action: everything under the headline stops growing at AX3.
@Suite("Answer panel at accessibility sizes")
struct AnswerPanelSizeTests {
    /// Records the text size its content is laid out at.
    struct SizeProbe: View {
        let seen: Seen
        @Environment(\.dynamicTypeSize) private var size
        var body: some View {
            seen.add("\(size)")
            return Text("Remind me to leave").font(.wbAction)
        }
    }

    /// Lays `view` out at `size` (macOS doesn't scale fonts by it, so this
    /// checks the size each part is given, not points).
    @MainActor
    func height(_ view: some View, at size: DynamicTypeSize) -> CGFloat {
        let r = ImageRenderer(content: view.environment(\.dynamicTypeSize, size).frame(width: 400, alignment: .leading))
        return r.nsImage?.size.height ?? 0
    }

    @MainActor
    @Test func theActionStopsGrowingWithTheDetail() throws {
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-ax-\(UUID().uuidString)"))
        DemoData.install(into: store, now: DemoData.screenshotInstant)
        var settings = UserSettings()
        settings.commutes = [DemoData.commute]
        settings.defaultCommuteId = DemoData.commute.id
        let state = try #require(
            ClockState.make(settings: settings, store: store, now: DemoData.screenshotInstant, deviceTimeZone: DemoData.zone))
        #expect(state.answer.text.headline == "Leave here in 12 min")
        let seen = Seen()
        let panel = AnswerPanel(answer: state.answer, style: state.style, lang: state.lang) { SizeProbe(seen: seen) }
        _ = height(panel, at: .accessibility5)
        // The detail's limit; before, the action grew on to AX5 and was
        // larger than the detail (docs/screenshots/ios/main-largest-text.png).
        #expect(seen.values.last == "\(AnswerText.supportingTextLimit)", "the action is laid out at \(seen.values)")
        _ = height(panel, at: .xxLarge)
        #expect(seen.values.last == "\(DynamicTypeSize.xxLarge)", "below the limit it follows the rider's size")
    }
}

@Suite("Bundle member scanner")
struct JSONMembersTests {
    @Test func findsMembersWithoutParsingValues() throws {
        let json = #"{ "a" : "x\"}y", "b":{"c":[1,{"d":"}]"}]} ,"e":-3.5e2, "f":true,"g":null }"#
        let data = Data(json.utf8)
        let members = try JSONMembers.scan(data, data.startIndex..<data.endIndex)
        #expect(members.map(\.key) == ["a", "b", "e", "f", "g"])
        let values = members.map { String(bytes: data[$0.value], encoding: .utf8) ?? "" }
        #expect(values == [#""x\"}y""#, #"{"c":[1,{"d":"}]"}]}"#, "-3.5e2", "true", "null"])
        let nested = try JSONMembers.scan(data, members[1].value)
        #expect(nested.map(\.key) == ["c"])
    }

    @Test func rejectsTruncatedJSON() {
        let data = Data(#"{"a":{"b":1}"#.utf8)
        #expect(throws: JSONMembers.Malformed.self) { try JSONMembers.scan(data, data.startIndex..<data.endIndex) }
    }

    /// Decoding a few days gives exactly the full decode's files for them.
    @Test func aSelectionDecodesTheSameDays() throws {
        let data = try Data(contentsOf: BundledTimetableTests.dataURL)
        let s = try BundledTimetableTests.sidecar()
        let now = BundledTimetableTests.ordinaryMorning(s)
        let all = try BundledTimetable.decode(data)
        let some = try BundledTimetable.decode(data, selection: .init(now: now, maxDays: 10))
        #expect(some.days.count == 10)
        #expect(some.dates == all.dates)
        #expect(some.manifest == all.manifest)
        #expect(some.terminals == all.terminals)
        for (date, file) in some.days { #expect(all.days[date] == file) }
        let yesterday = WBTime.addDays(WBTime.localDate(now, "America/Los_Angeles"), -1)
        #expect(some.days.keys.min() == yesterday)
    }
}

/// The dots after TO and the mode row under the route (docs/design/mode-picker.md):
/// the dots hang below the route's frame, so the row's 16 pt has to clear them.
@Suite("Live boats sheet")
struct SheetStopTests {
    @Test func aDragFollowsTheFingerBetweenTheStops() {
        #expect(SheetStop.height(from: .part, dragged: -100, in: 1000) == 520)
        #expect(SheetStop.height(from: .part, dragged: 900, in: 1000) == 200)
        #expect(SheetStop.height(from: .part, dragged: -900, in: 1000) == 800)
    }

    @Test func aDragRestsAtTheNearestStop() {
        #expect(SheetStop.nearest(to: -0.5) == .low)
        #expect(SheetStop.nearest(to: 0.25) == .low)
        #expect(SheetStop.nearest(to: 0.5) == .part)
        #expect(SheetStop.nearest(to: 1.4) == .open)
    }

    @Test func oneBoatNeedsLessRoomPartOpen() {
        #expect(SheetStop.allCases.map { $0.share(one: true) } == [0.2, 0.3, 0.8])
        #expect(SheetStop.height(from: .part, dragged: -100, in: 1000, one: true) == 400)
        #expect(SheetStop.nearest(to: 0.27, one: true) == .part)
        #expect(SheetStop.nearest(to: 0.27) == .low)
    }

    @Test func aTapOpensThenGoesBackToPartOpen() {
        #expect(SheetStop.allCases.map(\.tapped) == [.part, .open, .part])
    }
}

@Suite("Dots after TO")
struct FadingDotsLayoutTests {
    @Test @MainActor func theLastDotClearsThePanel() {
        #expect(FadingDots.reach == 19.5)
        #expect(WB.Metric.panelMargin - (FadingDots.reach - RouteView.dotInset) == 12.5)
        let stopLine: CGFloat = 21
        // Woodstock's dock route: TO's dot `stopLine / 2 - 6` (4.5) up, 24 above the panel.
        #expect(24 - (FadingDots.reach - (stopLine / 2 - 6)) == 9)
    }
}
