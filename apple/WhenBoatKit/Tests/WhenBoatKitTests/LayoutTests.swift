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
        #expect(DotSeparatedText.keepingTogether("Leave in 1 hr 15 min") == "Leave in 1\(nbsp)hr 15\(nbsp)min")
        // A row's arrival: the word stays with its time, in both clocks.
        #expect(DotSeparatedText.keepingTogether("arrives 5:45") == "arrives\(nbsp)5:45")
        #expect(DotSeparatedText.keepingTogether("arrives 17:45") == "arrives\(nbsp)17:45")
        #expect(DotSeparatedText.keepingTogether("arrives 5:45 PM") == "arrives\(nbsp)5:45\(nbsp)PM")
        #expect(DotSeparatedText.keepingTogether("The ferry arrives soon") == "The ferry arrives soon")
        // Words that merely start like a unit are left alone.
        #expect(DotSeparatedText.keepingTogether("3 minutes, 2 PMs") == "3 minutes, 2 PMs")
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
            #expect(parts.joined(separator: DotSeparatedText.separator).replacingOccurrences(of: "\u{00A0}", with: " ") == s)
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
        #expect(state.answer.text.headline == "Leave in 12 min")
        let seen = Seen()
        let panel = AnswerPanel(answer: state.answer, style: state.style) { SizeProbe(seen: seen) }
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
@Suite("Dots after TO")
struct FadingDotsLayoutTests {
    @Test func theLastDotClearsTheModeRowByNinePoints() {
        #expect(FadingDots.reach == 19.5)
        // WhenBoat: TO's dot sits `stopLine / 2 + 2` (12.5 at the default 21) above the route's bottom.
        let stopLine: CGFloat = 21
        #expect(16 - (FadingDots.reach - (stopLine / 2 + 2)) == 9)
        // Woodstock's dock route: TO's dot `stopLine / 2 - 6` (4.5) up, so its row starts 8 further down (24).
        #expect(24 - (FadingDots.reach - (stopLine / 2 - 6)) == 9)
    }
}
