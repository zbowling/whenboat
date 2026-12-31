import XCTest

/// The edge rules on recorded cases, no app needed: `StoreScreenshots` runs
/// `failure()` before its scenes, so a run whose check would miss a cut
/// shoots nothing. The first case is a timetable on an iPhone 16 Plus (points)
/// whose `9:25 departed · arrives 10:00` row sits half under the pinned
/// `TODAY · TUE DEC 8`: a check from the status bar's bottom would pass it.
@MainActor
final class StoreEdgeChecks: XCTestCase {
    typealias Piece = StoreScreenshots.Piece

    /// The list's top (under `Larkspur → San Francisco`) and the screen's bottom.
    static let listTop: CGFloat = 147
    static let bottom: CGFloat = 932

    /// The day header at the list's top, the departed row half under it, then
    /// a row every 54 pt, on past the screen's bottom.
    static func timetable(rowShift: CGFloat = 0) -> [Piece] {
        let header = CGRect(x: 0, y: listTop, width: 430, height: 30)
        var out = [
            Piece(key: "48|TODAY · TUE DEC 8", frame: CGRect(x: 24, y: 158, width: 120, height: 14), block: header, listed: true)
        ]
        for i in 0..<16 {
            let top = 150 + CGFloat(i) * 54 - rowShift
            let row = CGRect(x: 0, y: top, width: 430, height: 54)
            let (time, words) = i == 0 ? ("9:25", "departed · arrives 10:00") : ("row \(i)", "leave · arrives \(i)")
            out.append(Piece(key: "48|\(time)", frame: CGRect(x: 24, y: top + 18, width: 44, height: 22), block: row, listed: true))
            out.append(Piece(key: "48|\(words)", frame: CGRect(x: 88, y: top + 18, width: 200, height: 22), block: row, listed: true))
        }
        return out
    }

    /// Why the rules fail a case, or nil when they hold.
    static func failure() -> String? {
        pinnedHeaderFailure() ?? noHeaderFailure() ?? fadeFailure() ?? bottomMarginFailure() ?? cardFailure() ?? footnoteFailure()
    }

    /// A row half under the pinned day header is cut, and the solver clears it.
    private static func pinnedHeaderFailure() -> String? {
        let cut = StoreScreenshots.cutPiece(timetable(), top: listTop, bottom: bottom, mayHideUnderTop: true)
        guard cut == "9:25" else { return "a row half under the pinned day header isn't cut (\(cut ?? "nothing"))" }
        let (edge, pinned) = StoreScreenshots.pinnedTop(timetable(), top: listTop)
        guard edge == listTop + 30, pinned == ["48|TODAY · TUE DEC 8"] else { return "the pinned header isn't the top edge (\(edge))" }
        // The solver's shift (the header stays put, the rows move) leaves nothing cut.
        let moving = timetable().filter { !pinned.contains($0.key) }
        guard
            let t = StoreScreenshots.edgeShift(
                moving.map(\.frame), top: edge, bottom: bottom, minShift: 0, mayHideUnderTop: true, required: nil)
        else { return "no clean position for the timetable" }
        if let left = StoreScreenshots.cutPiece(timetable(rowShift: t), top: listTop, bottom: bottom, mayHideUnderTop: true) {
            return "after a shift of \(t) pt, \(left) is still cut"
        }
        // A row mostly under the header, hanging above the list's top: the header is still the one pinned.
        if StoreScreenshots.pinnedTop(timetable(rowShift: 20), top: listTop).pinned != ["48|TODAY · TUE DEC 8"] {
            return "a row hanging above the list's top counts as the header"
        }
        // A row's text 1 pt below the pinned header, the rest under it: its descenders show (cut).
        let hanging = timetable(rowShift: 150 + 18 + 22 - (listTop + 30) - 1)
        guard StoreScreenshots.cutPiece(hanging, top: listTop, bottom: bottom, mayHideUnderTop: true) != nil else {
            return "a row's text hanging 1 pt below the pinned header isn't cut"
        }
        return nil
    }

    /// Nothing counts as a pinned header when none is.
    private static func noHeaderFailure() -> String? {
        // Rows clear of the header (none under it): nothing pinned, nothing cut.
        let clear = timetable(rowShift: -27)
        if !StoreScreenshots.pinnedTop(clear, top: listTop).pinned.isEmpty { return "a header with no row under it counts as pinned" }
        if let c = StoreScreenshots.cutPiece(clear, top: listTop, bottom: bottom, mayHideUnderTop: true) {
            return "a clear list is cut at \(c)"
        }
        // Outside a list, a button over its own text is never a header.
        let button = [
            Piece(
                key: "9|Full timetable", frame: CGRect(x: 0, y: 59, width: 200, height: 44),
                block: CGRect(x: 0, y: 59, width: 200, height: 44)),
            Piece(
                key: "48|Full timetable", frame: CGRect(x: 10, y: 70, width: 120, height: 22),
                block: CGRect(x: 10, y: 70, width: 120, height: 22)),
        ]
        if !StoreScreenshots.pinnedTop(button, top: 59).pinned.isEmpty { return "a button over its own text counts as a pinned header" }
        return nil
    }

    /// The list's bottom fade (Woodstock's timetable: a two-line note half faded, half
    /// sharp): a row across its bottom is cut, and the solver finds a position with none across it.
    private static func fadeFailure() -> String? {
        let fade: CGFloat = 870
        let band = fade...(fade + 28)
        let faded = timetable(rowShift: -10)
        guard StoreScreenshots.cutPiece(faded, top: listTop, bottom: bottom, mayHideUnderTop: true, fade: band) != nil else {
            return "a row across the bottom of the list's fade isn't cut"
        }
        let (fadedEdge, fadedPinned) = StoreScreenshots.pinnedTop(faded, top: listTop)
        guard
            let u = StoreScreenshots.edgeShift(
                faded.filter { !fadedPinned.contains($0.key) }.map(\.frame), top: fadedEdge, bottom: bottom, minShift: -100,
                mayHideUnderTop: true, required: nil, fade: band)
        else { return "no position with no row across the bottom of the list's fade" }
        if let left = StoreScreenshots.cutPiece(
            timetable(rowShift: -10 + u), top: listTop, bottom: bottom, mayHideUnderTop: true, fade: band)
        {
            return "after a shift of \(u) pt, \(left) is still cut or across the fade's bottom"
        }
        return nil
    }

    /// A row whole but 4 pt from the screen's bottom (Woodstock's timetable:
    /// `10:26 leave 9:53` read as running off the screen): cut within the margin, and the
    /// solver finds a position with no text that close.
    private static func bottomMarginFailure() -> String? {
        let margin = StoreScreenshots.bottomMargin
        let low = timetable(rowShift: 18)
        if StoreScreenshots.cutPiece(low, top: listTop, bottom: bottom, mayHideUnderTop: true) != nil {
            return "a whole row clear of every edge is cut"
        }
        guard let lowCut = StoreScreenshots.cutPiece(low, top: listTop, bottom: bottom, mayHideUnderTop: true, bottomMargin: margin),
            lowCut.contains("14")
        else { return "a row 4 pt from the screen's bottom isn't cut within the \(margin) pt margin" }
        let (lowEdge, lowPinned) = StoreScreenshots.pinnedTop(low, top: listTop)
        guard
            let v = StoreScreenshots.edgeShift(
                low.filter { !lowPinned.contains($0.key) }.map(\.frame), top: lowEdge, bottom: bottom, minShift: -100,
                mayHideUnderTop: true, required: nil, bottomMargin: margin)
        else { return "no position with no row within \(margin) pt of the screen's bottom" }
        if let left = StoreScreenshots.cutPiece(
            timetable(rowShift: 18 + v), top: listTop, bottom: bottom, mayHideUnderTop: true, bottomMargin: margin)
        {
            return "after a shift of \(v) pt, \(left) is still within the bottom margin or cut"
        }
        return nil
    }

    /// The bottom of a sheet's bar.
    private static let bar: CGFloat = 110

    /// A sheet's first card (a form's cell, its fill) with its top under the bar and its
    /// text whole below it (Woodstock es reminder): cut; and the solver shows
    /// the card whole (the content starts 40 pt above, at its top).
    private static func cardFailure() -> String? {
        func sheet(_ shift: CGFloat) -> [Piece] {
            let card = CGRect(x: 20, y: 100 - shift, width: 390, height: 190)
            return [
                Piece(key: "card|reminder-from", frame: card, block: card, listed: true, card: true),
                Piece(key: "48|From", frame: CGRect(x: 40, y: 120 - shift, width: 60, height: 22), block: card, listed: true),
                Piece(key: "48|To", frame: CGRect(x: 40, y: 200 - shift, width: 60, height: 22), block: card, listed: true),
            ]
        }
        guard StoreScreenshots.cutPiece(sheet(0), top: bar, bottom: bottom, mayHideUnderTop: false) == "reminder-from" else {
            return "a card whose top is under the sheet's bar, its text whole, isn't cut"
        }
        if let c = StoreScreenshots.cutPiece(sheet(0).filter { !$0.card }, top: bar, bottom: bottom, mayHideUnderTop: false) {
            return "the card's texts alone are cut (\(c)): the case doesn't test the card"
        }
        // 2 pt of the card's top under the bar (within a text's leading allowance): still cut.
        guard StoreScreenshots.cutPiece(sheet(-8), top: bar, bottom: bottom, mayHideUnderTop: false) == "reminder-from" else {
            return "a card 2 pt under the sheet's bar isn't cut (a card's fill has no leading)"
        }
        let now = sheet(0)
        guard
            let w = StoreScreenshots.edgeShift(
                now.filter { !$0.card }.map(\.frame), top: bar, bottom: bottom, minShift: -40, mayHideUnderTop: false, required: nil,
                cards: now.filter(\.card).map(\.frame))
        else { return "no position with the sheet's first card whole" }
        if let left = StoreScreenshots.cutPiece(sheet(w), top: bar, bottom: bottom, mayHideUnderTop: false) {
            return "after a shift of \(w) pt, \(left) is still under the sheet's bar"
        }
        if 100 - w < bar {
            return "after a shift of \(w) pt, the card's top is \(bar - (100 - w)) pt under the sheet's bar"
        }
        return nil
    }

    /// A sheet's footnote whole but 4 pt from the screen's bottom: cut within the margin.
    private static func footnoteFailure() -> String? {
        let note = Piece(key: "48|aplicando.", frame: CGRect(x: 40, y: bottom - 26, width: 300, height: 22), block: .zero, listed: true)
        guard
            StoreScreenshots.cutPiece([note], top: bar, bottom: bottom, mayHideUnderTop: false, bottomMargin: StoreScreenshots.bottomMargin)
                != nil
        else { return "a sheet's footnote 4 pt from the screen's bottom isn't cut within the margin" }
        return nil
    }

    func testTheEdgeRulesHold() {
        XCTAssertNil(Self.failure(), Self.failure() ?? "")
    }
}
