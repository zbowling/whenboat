import XCTest

extension StoreScreenshots {
    /// The reminder sheet: its last button (On my way, or Show on Lock Screen)
    /// wholly above the home indicator (long translations, `Voy en camino`,
    /// push it below the fold), nothing under the sheet's bar (From shows
    /// whole at the top, never a blurred ghost behind `Close`), and nothing
    /// cut at the bottom edge: the notification footnote is either whole and
    /// clear of the screen's bottom by the timetable's margin, or wholly below
    /// the fold (Woodstock es: its last line, `aplicando.`, ended 3
    /// to 5 pt above the bottom and read as running off the screen). WhenBoat's
    /// iPhone sheet in Chinese has no such position (its footnote needs 51 pt and
    /// From stays whole for 35), so there the footnote alone may be cut.
    func settleSheet(_ app: XCUIApplication) {
        noteMayBeCut =
            !woodstock && UIDevice.current.userInterfaceIdiom == .phone && ["zh-Hans", "zh-Hant"].contains(env["WB_STORE_LANGUAGE"])
        defer { noteMayBeCut = false }
        let form = app.descendants(matching: .any).matching(
            NSPredicate(
                format: "elementType IN %@", [XCUIElement.ElementType.collectionView.rawValue, XCUIElement.ElementType.table.rawValue])
        ).containing(.any, identifier: "reminder-from").firstMatch
        // The last button that fits with From whole at the top: On my way, else
        // Show on Lock Screen, else Set leave alert (On my way then waits wholly
        // below the fold in the longest languages).
        let buttons = ["reminder-on-my-way", "reminder-show-lock-screen", "reminder-set-alert"].filter { app.buttons[$0].exists }
        // The form's cards (its cells) count by their own frame at the top: a card whose
        // rounded top is under the bar reads as cut even with its text whole below it
        // (Woodstock es: the From card's fill ran up to the bar's divider).
        settleEdges(
            app, root: form, top: navigationBarBottom(app), required: buttons.map { ($0, 20) }, bottomMargin: Self.bottomMargin,
            cards: true)
    }

    /// A main screen: nothing under the status bar and nothing cut at the
    /// screen's bottom edge (a row or `Full timetable` half on screen).
    func settleMain(_ app: XCUIApplication) {
        settleEdges(app, root: app, top: statusBarBottom(app))
    }

    func navigationBarBottom(_ app: XCUIApplication) -> CGFloat {
        let bar = app.navigationBars.firstMatch
        return bar.exists ? bar.frame.maxY : statusBarBottom(app)
    }

    /// The status bar's bottom: SpringBoard's (or the app's) bar, else the
    /// top safe area of the store devices (iPhone 59 pt, iPad 24 pt).
    private func statusBarBottom(_ app: XCUIApplication) -> CGFloat {
        for bar in [springboard.statusBars.firstMatch, app.statusBars.firstMatch] where bar.exists && bar.frame.height > 0 {
            return bar.frame.maxY
        }
        return app.frame.width > 600 ? 24 : 59
    }

    /// A text or control on screen, as the edge check sees it.
    struct Piece {
        var key: String
        var frame: CGRect
        /// The row or header it sits in when it's in a list (the scrolling
        /// container's child that holds it), else its own frame. A list's rows
        /// and headers never overlap, except a pinned header over the rows
        /// passing under it.
        var block: CGRect
        /// In a list (`block` is its row or header).
        var listed = false
        /// A card's own frame (a form's cell, its rounded fill): counted at the top
        /// edge only, so a card whose top is under the bar is cut even with its text
        /// whole below it. At the bottom its texts count, as anywhere.
        var card = false
    }

    /// How close (pt) a list's text (a timetable row, a sheet's footnote) may come to the
    /// screen's bottom.
    static let bottomMargin: CGFloat = 12

    /// The texts and controls under `root` (not in a bar), with their frames:
    /// static texts, controls, and an element that speaks its own label with
    /// no text inside it (a combined element; one with texts inside counts by
    /// them, since its frame takes in its padding). A link's frame is
    /// its 44 pt tap target; what shows is the text in its middle, so a
    /// narrow button counts as that band (a full-width button's fill shows
    /// whole), and a list row that is one button counts by its texts. With
    /// `cards`, each cell of a list (a form's card, with its own fill) is a
    /// piece too, by its frame (`Piece.card`).
    private func pieces(_ root: XCUIElement, cards: Bool = false) -> [Piece] {
        guard let snap = try? root.snapshot() else { return [] }
        let kinds: Set<XCUIElement.ElementType> = [.staticText, .button, .link, .stepper, .switch, .segmentedControl, .textField]
        let bars: Set<XCUIElement.ElementType> = [.navigationBar, .statusBar, .toolbar, .tabBar, .keyboard]
        let scrollers: Set<XCUIElement.ElementType> = [.collectionView, .table, .scrollView]
        let width = snap.frame.width
        var out: [Piece] = []
        func hasText(_ e: any XCUIElementSnapshot) -> Bool {
            e.children.contains { kinds.contains($0.elementType) || hasText($0) }
        }
        func walk(_ e: any XCUIElementSnapshot, block: CGRect?) {
            if bars.contains(e.elementType) { return }
            let labelled = !e.label.isEmpty && [.other, .image].contains(e.elementType) && !hasText(e)
            // A list row that is one button, as tall as its row (the timetable's): the
            // row is its tap target and draws no fill of its own, so it counts by its
            // texts. Counted by its frame, a 48 pt row would straddle any edge inside
            // the list (a pinned header's bottom) unless the rows lined up with it.
            let rowButton =
                e.elementType == .button && block.map { abs($0.height - e.frame.height) < 1 } == true
                && e.frame.width >= (block?.width ?? width) * 0.8 && hasText(e)
            // Not a scroll bar's indicator or a container as tall as the screen.
            let piece = e.frame.width > 1 && e.frame.height > 1 && e.frame.height < snap.frame.height * 0.5
            // A text with texts or links inside counts by them: the footnote's
            // `© OpenStreetMap contributors` is a 42 pt text around a 14 pt link
            // (Woodstock: wholly below the fold, but its frame
            // straddled the bottom and no position was clean).
            let wrapper = e.elementType == .staticText && hasText(e)
            if kinds.contains(e.elementType) || labelled, piece, !rowButton, !wrapper {
                let name = e.identifier.isEmpty ? e.label : e.identifier
                var frame = e.frame
                if e.elementType == .button || e.elementType == .link, frame.width < width * 0.8, frame.height > 30 {
                    frame = frame.insetBy(dx: 0, dy: (frame.height - 26) / 2)
                }
                out.append(Piece(key: "\(e.elementType.rawValue)|\(name)", frame: frame, block: block ?? frame, listed: block != nil))
                // A control's own parts (a stepper's buttons) move with it.
                if e.elementType == .stepper || e.elementType == .segmentedControl { return }
            }
            if cards, e.elementType == .cell, block != nil, e.frame.height > 1, e.frame.width > width * 0.5,
                e.frame.height < snap.frame.height * 0.5
            {
                let name = e.identifier.isEmpty ? (e.label.isEmpty ? "card \(Int(e.frame.minY))" : e.label) : e.identifier
                out.append(Piece(key: "card|\(name)", frame: e.frame, block: e.frame, listed: true, card: true))
            }
            // A list's children are its rows and headers: each piece in one keeps its frame as its block.
            let lists = scrollers.contains(e.elementType)
            e.children.forEach { walk($0, block: lists ? $0.frame : block) }
        }
        walk(snap, block: nil)
        if noteMayBeCut, let last = out.first(where: { $0.key.hasSuffix("|reminder-on-my-way") }) {
            out.removeAll {
                !$0.card && $0.key.hasPrefix("\(XCUIElement.ElementType.staticText.rawValue)|") && $0.frame.minY >= last.frame.maxY
            }
        }
        return out
    }

    /// Scrolls `root`'s content (by slow drags, measured after each) to the
    /// nearest position where every text and control is wholly inside
    /// `top`...screen bottom or wholly outside it: none straddles the top or
    /// the bottom edge. The top is the lower of `top` and the root's own top
    /// (a list ends where it starts), and below a pinned header when the root
    /// has one (`pinnedTop`: the timetable's day header, which stays put while
    /// its rows pass under it, so a row half under it is cut). Unless
    /// `mayHideUnderTop`, nothing may sit under the top at all (a sheet's bar
    /// blurs what's behind it into a ghost; the status bar would draw over
    /// it). `required`: an identifier that must end up wholly visible, at
    /// least that many points above the bottom (the home indicator). The
    /// content starts at its top (offset 0), and of the clean positions the
    /// one nearest it is taken (a drag that coasted past one comes back).
    /// `fade`: the root draws a fade that tall at its bottom (the timetable's),
    /// ending above the home indicator while the rows go on, sharp, under it:
    /// no text may cross the fade's bottom (half faded, half sharp, it reads
    /// as cut; a line in the fade fades whole, as the app means it to).
    /// `bottomMargin`: no text may end within that many points above the
    /// screen's bottom (whole, but so close it reads as running off it).
    /// `cards`: a list's cells count by their own frame at the top
    /// (`Piece.card`). Rejects the scene, naming the first piece cut, when no
    /// such position exists.
    func settleEdges(
        _ app: XCUIApplication, root: XCUIElement, top: CGFloat, mayHideUnderTop: Bool = false, required: [(String, CGFloat)] = [],
        fade: CGFloat = 0, bottomMargin: CGFloat = 0, cards: Bool = false
    ) {
        guard root.waitForExistence(timeout: 5) else {
            dump(app, "edges-no-root")
            return
        }
        let bottom = app.frame.height
        // The fade sits on the bottom safe area's top (the home indicator's 34 pt on
        // iPhone, 20 on iPad; seen at 873-898 pt on a 932 pt iPhone):
        // rows below it, under the home indicator, show whole.
        let safeBottom = min(root.frame.maxY, bottom - (app.frame.width > 600 ? 20 : 34))
        let band: ClosedRange<CGFloat>? = fade > 0 ? (safeBottom - fade)...safeBottom : nil
        if let band { print("store: edges: fade \(band), root \(root.frame)") }
        let visibleTop = max(top, root.frame.minY)
        var offset: CGFloat = 0
        // After a scroll the list's scroll indicator fades out slowly: a shot
        // taken 2 s after a 5 pt move still had a faint bar down the right edge
        // (en answer). Wait it out before the scene's checks and shot.
        var scrolled = false
        defer { if scrolled { sleep(4) } }
        // UIKit keeps the first points of a drag (touch slop, about 10 pt): learned below.
        var slop: CGFloat = 10
        // Pieces seen to stay put while the content moved: pinned.
        var stayed: Set<String> = []
        var now = pieces(root, cards: cards)
        // Every piece seen so far, where it sits in the content (its frame at offset 0): a
        // list reports only the rows on screen, so each try adds the rows it saw, and the
        // solver plans with all of them, not just the last snapshot's.
        var seen: [String: Piece] = [:]
        var everPinned: Set<String> = []
        // The lowest edge a pinned header has made. A header at its own place in the
        // content isn't pinned yet, but any move up pins it again: planned against the
        // bare top, a move put a row half under it, the next moved back, and the tries
        // ran out (Woodstock's timetable after a drag that coasted).
        var headerEdge = visibleTop
        let attempts = 8
        for attempt in 0..<attempts {
            let (pinnedEdge, pinned) = Self.pinnedTop(now.filter { !$0.card }, top: visibleTop, known: stayed)
            headerEdge = max(headerEdge, pinnedEdge)
            let edge = headerEdge
            let moving = now.filter { !pinned.contains($0.key) }
            everPinned.formUnion(pinned)
            for p in moving {
                var q = p
                q.frame = p.frame.offsetBy(dx: 0, dy: offset)
                q.block = p.block.offsetBy(dx: 0, dy: offset)
                seen["\(p.key)@\(Int(q.frame.minY.rounded()))"] = q
            }
            let known: [Piece] = seen.values.filter { !everPinned.contains($0.key) }.map { p in
                var q = p
                q.frame = p.frame.offsetBy(dx: 0, dy: -offset)
                q.block = p.block.offsetBy(dx: 0, dy: -offset)
                return q
            }
            // `seenTop` below: the first snapshot showed all there is from offset 0 down, the
            // space above a sheet's first card too, so a drag that coasted may come back to it.
            // The first required piece a clean position can show whole (none required: any clean position).
            let options: [(CGRect, CGFloat)?] =
                required.isEmpty
                ? [nil] : required.compactMap { r in moving.first { !$0.card && $0.key.hasSuffix("|\(r.0)") }.map { ($0.frame, r.1) } }
            // A clean position within what this snapshot shows first (`seenBottom`: rows below
            // the last one reported may come in and break it); else one past it, a step that
            // shows more of the list (Woodstock's Spanish timetable, stepped on into
            // new rows each try until its tries ran out).
            func shift(_ seenBottom: CGFloat?) -> CGFloat? {
                options.lazy.compactMap {
                    Self.edgeShift(
                        known.filter { !$0.card }.map(\.frame), top: edge, bottom: bottom, minShift: -offset,
                        mayHideUnderTop: mayHideUnderTop, required: $0, fade: band, bottomMargin: bottomMargin,
                        cards: known.filter(\.card).map(\.frame),
                        seenTop: min(visibleTop - offset, known.map(\.block.minY).min() ?? .infinity), seenBottom: seenBottom)
                }.first
            }
            guard let t = shift(known.map(\.block.maxY).max()) ?? shift(nil)
            else {
                let cut = Self.cutPiece(
                    now, top: visibleTop, bottom: bottom, mayHideUnderTop: mayHideUnderTop, known: stayed, fade: band,
                    bottomMargin: bottomMargin)
                print("store: edges: no clean position (\(cut ?? "?"))")
                dump(app, "edges-cut \(cut ?? "?")", fail: false)
                reject("cut-at-edge-\(cut ?? "?")")
                return
            }
            if abs(t) < 0.5 { return }
            guard attempt < attempts - 1 else { break }
            let (moved, after) = scrollContent(app, by: t + (t > 0 ? slop : -slop), compare: moving, root: root, cards: cards)
            scrolled = true
            offset += moved
            print(
                "store: edges: asked \(t) (+\(slop) slop), moved \(moved), top \(edge)\(pinned.isEmpty ? "" : " under \(pinned.count) pinned")"
            )
            // What stayed put while the rest moved is pinned (a list's header): the next try's top.
            if abs(moved) > 4 { stayed.formUnion(Self.stayedPut(now, after, top: visibleTop)) }
            now = after
            // Learn the slop from the shortfall (a drag that moved nothing lost it all).
            if abs(moved) < abs(t) - 0.5 { slop = min(40, slop + (abs(t) - abs(moved))) }
            if abs(moved) > abs(t) + 0.5 { slop = max(0, slop - (abs(moved) - abs(t))) }
        }
        if let cut = Self.cutPiece(
            pieces(root, cards: cards), top: visibleTop, bottom: bottom, mayHideUnderTop: mayHideUnderTop, known: stayed, fade: band,
            bottomMargin: bottomMargin)
        {
            dump(app, "edges-cut \(cut)", fail: false)
            reject("cut-at-edge-\(cut)")
        }
    }

    /// The pieces at `top` that are where they were `before` the content moved.
    private static func stayedPut(_ before: [Piece], _ after: [Piece], top: CGFloat) -> [String] {
        let was = Dictionary(before.map { ($0.key, $0.frame.minY) }, uniquingKeysWith: { a, _ in a })
        return after.filter { p in p.block.minY <= top + 4 && was[p.key].map { abs($0 - p.frame.minY) < 0.5 } == true }.map(\.key)
    }

    /// The top edge under a list's pinned header, and the pinned pieces. A
    /// pinned header (the timetable's `TODAY · TUE DEC 8`) sits at the list's
    /// top while its rows pass under it, so a row half under it is cut there:
    /// the edge is the header's bottom, not the list's top. A piece is pinned
    /// when it was seen to stay put while the content moved (`known`), or when
    /// it's in a list, its block (row or header) is at `top` (within 8 pt, or pushed up past
    /// it by the next one), and another list piece's block overlaps it by more
    /// than a line's leading (a list's rows and headers never overlap, except
    /// a pinned header over a row passing under it; of two such blocks the one
    /// nearer `top` is the header, the shorter when they're level, so a row
    /// half under it or hanging above the list's top never is). Pieces outside a list (a button
    /// and its own text) never count. `top` when nothing is pinned.
    static func pinnedTop(_ pieces: [Piece], top: CGFloat, known: Set<String> = []) -> (top: CGFloat, pinned: Set<String>) {
        var headers: [CGRect] = pieces.filter { known.contains($0.key) }.map(\.block)
        for a in pieces where a.listed && a.block.minY <= top + 8 && a.block.maxY > top + inkless {
            let over = pieces.contains { b in
                guard b.listed, b.block != a.block else { return false }
                let overlap = min(a.block.maxY, b.block.maxY) - max(a.block.minY, b.block.minY)
                guard overlap > inkless, a.block.intersects(b.block) else { return false }
                // The header is the one nearer the list's top (the shorter when they're level).
                let da = abs(a.block.minY - top), db = abs(b.block.minY - top)
                return da < db - 0.5 || (abs(da - db) <= 0.5 && a.block.height < b.block.height)
            }
            if over { headers.append(a.block) }
        }
        guard !headers.isEmpty else { return (top, []) }
        let pinned = Set(pieces.filter { p in headers.contains { $0 == p.block } }.map(\.key))
        return (max(top, headers.map(\.maxY).max() ?? top), pinned)
    }

    /// The shift `t` (content moves up by `t`; negative moves it down, never
    /// past `minShift`, the top of the content) after which no frame
    /// straddles `top` or `bottom` (and, unless `mayHideUnderTop`, none is
    /// under `top` while still on screen), none crosses the bottom of `fade`, and
    /// `required` is wholly visible: of those, the one leaving the content
    /// nearest its top (from the top, the smallest move; past a clean
    /// position, back to it); nil when there is none. `bottomMargin`: no frame
    /// ends within that many points above `bottom` while still on screen.
    /// `cards`: frames held to the top edge only (`Piece.card`).
    static func edgeShift(
        _ frames: [CGRect], top: CGFloat, bottom: CGFloat, minShift: CGFloat, mayHideUnderTop: Bool, required: (CGRect, CGFloat)?,
        fade: ClosedRange<CGFloat>? = nil, bottomMargin: CGFloat = 0, cards: [CGRect] = [], seenTop: CGFloat? = nil,
        seenBottom: CGFloat? = nil
    ) -> CGFloat? {
        // Each frame forbids an open interval of shifts, and how much of the frame's top and
        // bottom may pass the edge with nothing showing (a line's leading, `inkless`; under a
        // list's top edge, a pinned header, only `inklessBelow`: a descender sits there; a
        // card's top none, `cardInkless`: it's fill, its rounded corner starts there).
        var forbidden: [(lo: CGFloat, hi: CGFloat, above: CGFloat, below: CGFloat)] = []
        for f in frames {
            forbidden.append((f.minY - bottom, f.maxY - bottom + bottomMargin, inkless, inkless))
            forbidden.append(
                mayHideUnderTop ? (f.minY - top, f.maxY - top, inkless, inklessBelow) : (f.minY - top, f.maxY, inkless, inkless))
            if let fade { forbidden.append((f.minY - fade.upperBound, f.maxY - fade.upperBound, inkless, inkless)) }
        }
        for f in cards {
            forbidden.append(
                mayHideUnderTop ? (f.minY - top, f.maxY - top, cardInkless, inkless) : (f.minY - top, f.maxY, cardInkless, inkless))
        }
        // Never past what this snapshot shows (`seenTop`: the top of the first row or piece
        // it reports): moved down, content above it (a list reports only the cells on
        // screen) would come in under the top, so a shift back toward the content's top
        // stops where that unseen content would still be hidden under the top (Woodstock's
        // timetable: a shift back predicted clean met the row above, and the
        // solver went back and forth until its tries ran out).
        var lo = max(minShift, min(0, (seenTop ?? -.infinity) - top))
        // Never past the end of what's there (the content can't scroll further).
        var hi = max(0, (frames.map(\.maxY).max() ?? bottom) - bottom + 40)
        // And, given `seenBottom` (the last row reported), never so far that a row below it comes in.
        if let seenBottom { hi = min(hi, max(0, seenBottom - bottom)) }
        if let req = required {
            lo = max(lo, req.0.maxY - (bottom - req.1))
            hi = min(hi, req.0.minY - top)
        }
        guard lo <= hi else { return nil }
        // A text's frame takes in its line's leading: 3 pt of it past an edge shows no ink.
        let ok: (CGFloat) -> Bool = { t in t >= lo && t <= hi && !forbidden.contains { t > $0.lo + $0.above && t < $0.hi - $0.below } }
        var candidates: [CGFloat] = [0, lo]
        // Each interval's ends, and its ends inside the leading allowance: a gap narrower
        // than a point between two intervals (Woodstock's Spanish sheet: its footnote whole
        // and its first card whole only at 37 to 38 pt) is found too.
        for (a, b, above, below) in forbidden { candidates += [a, b, a - 1, b + 1, a + above, b - below] }
        return candidates.filter(ok).min { abs($0 - minShift) < abs($1 - minShift) }
    }

    /// How far (pt) a frame may cross an edge with nothing showing: a line's leading.
    static let inkless: CGFloat = 3

    /// How far a text's bottom may hang below a pinned header with nothing showing: none,
    /// a descender reaches its frame's bottom (Woodstock's Spanish timetable:
    /// the `p` of `podrías` peeked out under `HOY · MAR 8 DIC` with 3 pt allowed, and a
    /// sliver of it with 1).
    static let inklessBelow: CGFloat = 0

    /// How far a card's top (a form's cell, its fill) may pass under the top edge: none.
    /// It has no leading, so any of it under the bar hides fill and the start of its
    /// rounded corner (Woodstock's Spanish reminder: the From card's top met
    /// the bar's divider with the text's 3 pt allowed).
    static let cardInkless: CGFloat = 0

    /// The first piece cut at an edge now, or nil: one that straddles the
    /// bottom, or the top (below a pinned header, `pinnedTop`), or unless
    /// `mayHideUnderTop` sits under the top while still on screen, or crosses
    /// the bottom of `fade`, or ends within `bottomMargin` above the bottom. A
    /// card (`Piece.card`) only at the top.
    static func cutPiece(
        _ now: [Piece], top visibleTop: CGFloat, bottom: CGFloat, mayHideUnderTop: Bool, known: Set<String> = [],
        fade: ClosedRange<CGFloat>? = nil, bottomMargin: CGFloat = 0
    ) -> String? {
        let (top, pinned) = pinnedTop(now.filter { !$0.card }, top: visibleTop, known: known)
        for p in now where !pinned.contains(p.key) {
            let f = p.frame
            if p.card {
                let under =
                    mayHideUnderTop
                    ? (f.minY < top - cardInkless && f.maxY > top + inkless) : (f.minY < top - cardInkless && f.maxY > inkless)
                if under { return String(String(p.key.split(separator: "|").last ?? "").prefix(40)) }
                continue
            }
            let atBottom = f.minY < bottom - inkless && f.maxY > bottom - bottomMargin + inkless
            let atTop =
                mayHideUnderTop ? (f.minY < top - inkless && f.maxY > top + inklessBelow) : (f.minY < top - inkless && f.maxY > inkless)
            let faded = fade.map { f.minY < $0.upperBound - inkless && f.maxY > $0.upperBound + inkless } ?? false
            if atBottom || atTop || faded { return String(String(p.key.split(separator: "|").last ?? "").prefix(40)) }
        }
        return nil
    }

    /// Drags the content up by `points` (down when negative), slowly so it
    /// doesn't coast, and returns how far it really moved (the median shift
    /// of the pieces in `before` seen again: pass the ones that move) and the
    /// pieces after.
    private func scrollContent(
        _ app: XCUIApplication, by points: CGFloat, compare before: [Piece], root: XCUIElement, cards: Bool = false
    ) -> (moved: CGFloat, after: [Piece]) {
        let height = app.frame.height
        let startY = points > 0 ? 0.75 : 0.35
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: startY))
        let distance = min(abs(points), height * 0.3)
        let end = start.withOffset(CGVector(dx: 0, dy: points > 0 ? -distance : distance))
        start.press(forDuration: 0.3, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.6)
        sleep(1)
        let now = pieces(root, cards: cards)
        let after = Dictionary(now.map { ($0.key, $0.frame.minY) }, uniquingKeysWith: { a, _ in a })
        let shifts = before.compactMap { p in after[p.key].map { p.frame.minY - $0 } }.sorted()
        return (shifts.isEmpty ? 0 : shifts[shifts.count / 2], now)
    }
}
