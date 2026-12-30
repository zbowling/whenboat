import Foundation
import WhenBoatKit
import WhenBoatUI

// How full each boat usually is (docs/flows/how-full.md): under the answer and
// on every row, WhenBoat's main screen and timetable only.

extension AppModel {
    func makeBusy() -> BusyModel {
        BusyModel(store: store, clock: config.clock) { [sync] link, etag in await sync.document(link, etag: etag) }
    }

    /// Asks for the document while the main screen shows rows and the manifest
    /// lists it. Never in Woodstock, and no request in demo mode.
    func followBusy() {
        guard config.fixedPair == nil else { return }
        busy.follow(store.manifest?.links.busy, shows: mainShowsRows && !config.demo)
    }

    /// Settings → Reset: the saved advisories, parking and passenger counts.
    func resetDocuments() {
        advisoryModel.reset()
        parking.reset()
        busy.reset()
    }

    /// How full the panel's ferry usually is; nil where the counts say nothing.
    ///
    /// Flow: docs/flows/how-full.md#show-it-under-the-answer
    func busyText(_ s: ClockState) -> BusyText? { s.answer.primary.flatMap { busyText($0.sailing, s) } }

    /// The same for each listed boat that runs, by row id.
    ///
    /// Flow: docs/flows/how-full.md#show-it-on-every-row
    func busyRows(_ rows: [SailingRowData], _ s: ClockState) -> [String: BusyRow] {
        guard busy.doc != nil else { return [:] }
        return Dictionary(rows.compactMap { r in busyText(r.sailing, s).map { (r.id, $0.row) } }, uniquingKeysWith: { a, _ in a })
    }

    /// `How full: from past Wednesdays, not live`, marked where the counts are invented.
    func busyNote(_ date: String) -> String {
        let demo = busy.doc?.synthetic == true ? String(localized: "Demo") : nil
        return [Busy.note(date, lang: lang), demo].compactMap { $0 }.joined(separator: DotSeparatedText.separator)
    }

    private func busyText(_ sailing: Sailing, _ s: ClockState) -> BusyText? {
        guard config.fixedPair == nil, let doc = busy.doc, sailing.status == .scheduled, sailing.suspension == nil,
            let departure = WBTime.parse(sailing.scheduledDeparture)
        else { return nil }
        let boat = boats.likely(sailing).map { (people: $0.people, bikes: $0.bikes) }
        return Busy.text(doc, from: s.from.id, to: s.to.id, departure: departure, boat: boat, lang: lang)
    }
}
