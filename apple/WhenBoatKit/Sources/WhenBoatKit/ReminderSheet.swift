import Foundation

// MARK: The reminder sheet's default (travel-time.md "The reminder sheet")

/// The reminder sheet's travel stepper default and, when a band set it, why.
public struct SheetDefault: Hashable, Sendable {
    public var minutes: Int
    /// `[held label, attribution, demo markers]` when the band set the
    /// default (it is above today's), else empty. Segments as the footnote's.
    public var caption: [FootnoteSegment]
}

extension ReminderPlanner {
    /// `sheetAccessMinutes(sailing, plan, here, armed, now)`: today's default
    /// (the armed reminder's minutes, else `T`), raised to the hold only for
    /// today's sailing within the 90 min horizon while near and held above
    /// `T`. It only ever moves an alert earlier than today's sheet would.
    /// Pinned by service/fixtures/reminders `sheet`.
    /// Flow: docs/flows/reminder.md#start-from-the-right-minutes
    public static func sheetAccessMinutes(
        board: DepartureBoard, sailingId: String, plan: Plan, here: Here?, armedMinutes: Int?, now: Date, style: ClockStyle,
        lang: String = "en"
    ) -> SheetDefault {
        guard let s = board.sailings.first(where: { $0.id == sailingId }) else {
            return SheetDefault(minutes: armedMinutes ?? plan.accessMinutes, caption: [])
        }
        let e = Engine.evaluate(s, now: now, plan: plan)
        // Armed minutes are whatever the rider kept.
        let base = armedMinutes ?? plan.accessMinutes
        guard let here else { return SheetDefault(minutes: base, caption: []) }
        let ctx = Engine.Context(board: board, now: now, plan: plan, here: here, style: style, lang: lang)
        func marks() -> [FootnoteSegment] {
            var out = [
                FootnoteSegment(
                    kind: .attribution, text: L10n.tr(lang, "footnote.osm"), spoken: L10n.tr(lang, "footnote.spoken.osm"),
                    url: TravelConstants.attributionUrl)
            ]
            func marker(_ key: String) -> FootnoteSegment {
                let words = L10n.tr(lang, key)
                return FootnoteSegment(kind: .demo, text: words, spoken: words)
            }
            if here.demo.location { out.append(marker("footnote.demoLocation")) }
            if here.demo.table { out.append(marker("footnote.demoTravelTimes")) }
            return out
        }
        let horizon = Int64(TravelConstants.hereHorizonMinutes) * 60_000
        if let trip = plan.trip {
            // The commute model keeps the rule exactly (commute-model.md "The
            // reminder sheet"): the estimate applies only when it is above `T`,
            // so a held basis below `T` never lowers the sheet's default.
            // Beyond the walk table the drive floor applies to every one of today's boats, as the rows use it
            // (pace/cases.json `rowTravel`), so an alert set here fires at the row's leave-by; a band only near
            // departure, within the horizon.
            let inHorizon = ctx.near && WBTime.millis(e.effectiveDeparture) <= WBTime.millis(now) + horizon
            guard let basis = ctx.tripBasis, basis.driveFloor || (basis.fromBand && inHorizon), basis.minutes > plan.accessMinutes,
                !trip.atFrom, ctx.departsToday(e)
            else { return SheetDefault(minutes: base, caption: []) }
            let raised = basis.minutes
            guard raised > base else { return SheetDefault(minutes: base, caption: []) }
            var about = FootnoteBasis.driveFloor(minutes: basis.minutes)
            if basis.fromBand, let held = trip.held {
                about = .band(
                    mode: held.key.mode, band: held.band.minutes, pace: trip.pace,
                    from: trip.hereBand == held.band ? nil : held.band.observedAt)
            }
            var caption: [FootnoteSegment] = []
            if let said = Pace.travelFootnote(
                basis: about, bufferMinutes: nil, accessTo: plan.accessTo, timeZone: board.timeZone, style: style, lang: lang)
            {
                caption.append(FootnoteSegment(kind: .here, text: said.text, spoken: said.spoken))
            }
            caption += marks()
            return SheetDefault(minutes: raised, caption: caption)
        }
        guard ctx.near, let held = ctx.held, held.basisMinutes > plan.accessMinutes, ctx.departsToday(e),
            WBTime.millis(e.effectiveDeparture) <= WBTime.millis(now) + horizon
        else { return SheetDefault(minutes: base, caption: []) }
        let fromBand = held.basisMinutes
        guard fromBand > base else { return SheetDefault(minutes: base, caption: []) }
        let l = Travel.heldLabel(held, here: here, now: now, timeZone: board.timeZone, style: style, lang: lang)
        return SheetDefault(minutes: fromBand, caption: [FootnoteSegment(kind: .here, text: l.text, spoken: l.spoken)] + marks())
    }

    /// `sheetCannotLine(board, sailingId, plan, here, now, clock)`: for a
    /// sailing whose main-screen row is `cannot` (`can't walk there in
    /// time`), rule 2's words for it with full times (`Can't walk to the
    /// 5:20 PM ferry in time`, ` · est. 5:22 PM` for a fresh estimate that
    /// moved it); nil for any other row and without `here`. The sheet shows it
    /// in place of `Time to leave now`, and keeps it when the rider's own
    /// minutes arm the alert. Too far to walk or bike from here, every boat
    /// still to leave today gets the footnote's reason instead (`Too far to
    /// walk from here`). Pinned by service/fixtures/reminders `sheetCannot`.
    public static func sheetCannotLine(
        board: DepartureBoard, sailingId: String, plan: Plan, here: Here?, now: Date, style: ClockStyle, lang: String = "en"
    ) -> String? {
        if let far = Engine.planNow(board: board, now: now, plan: plan).away?.tooFar {
            let ctx = Engine.Context(board: board, now: now, plan: plan, here: nil, style: style, lang: lang)
            guard let s = board.sailings.first(where: { $0.id == sailingId }) else { return nil }
            let e = Engine.evaluate(s, now: now, plan: plan)
            return e.effectiveDeparture > now && ctx.departsToday(e) ? L10n.tr(lang, "answer.tooFar.\(far.mode.rawValue)") : nil
        }
        guard let here else { return nil }
        let items = Engine.rowItems(board: board, now: now, plan: plan, here: here, style: style)
        guard let (e, row) = items.first(where: { $0.1.sailingId == sailingId }), row.kind == .cannot else { return nil }
        let ctx = Engine.Context(board: board, now: now, plan: plan, here: here, style: style, lang: lang)
        return Engine.missedNote(ctx, { WBTime.full($0, board.timeZone, style, lang: lang) }, e)
    }

    /// `remindTarget(board, plan, here, armed, now)`: the sailing a sheet
    /// opened over the main screen is for, the first usable one in departure
    /// order that is catchable under the sheet's own default, and that
    /// default. Without `here` it is the typed choice, as today. Pinned by
    /// service/fixtures/reminders `remindTarget`.
    /// Not called by the app: its sheets open for a boat already chosen, and `Remind me to leave` has no location.
    /// Flow: docs/flows/reminder.md#start-from-the-right-minutes
    public static func remindTarget(
        board: DepartureBoard, plan: Plan, here: Here?, armedMinutes: (Sailing) -> Int?, now: Date, style: ClockStyle,
        lang: String = "en"
    ) -> (sailingId: String, minutes: Int)? {
        let ordered = Engine.evaluateAll(board: board, now: now, plan: plan).filter(\.usable).sorted {
            if $0.effectiveDeparture != $1.effectiveDeparture { return $0.effectiveDeparture < $1.effectiveDeparture }
            if $0.scheduled != $1.scheduled { return $0.scheduled < $1.scheduled }
            return $0.sailing.id < $1.sailing.id
        }
        for e in ordered {
            let d = sheetAccessMinutes(
                board: board, sailingId: e.sailing.id, plan: plan, here: here, armedMinutes: armedMinutes(e.sailing), now: now,
                style: style, lang: lang)
            let leaveBy = e.effectiveDeparture.addingTimeInterval(-Double((d.minutes + plan.marginMinutes) * 60))
            if leaveBy >= now { return (e.sailing.id, d.minutes) }
        }
        return nil
    }
}
