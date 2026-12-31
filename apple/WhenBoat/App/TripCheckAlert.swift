#if os(iOS) && !WOODSTOCK
import ActivityKit
import Foundation
import UserNotifications
import WhenBoatKit

/// The notification after an On my way trip (docs/flows/trip-check.md): it
/// asks whether the rider made the boat, and reminds one who drove to pay for
/// parking on a day it costs. A local notification: the request carries its
/// words (`TripCheck`) and the trip's two terminals, and the answers are never
/// stored. It never asks for permission: without it, nothing is scheduled.
@MainActor
final class TripCheckAlert {
    nonisolated static let identifier = "trip-check"
    nonisolated static let made = "trip-made"
    nonisolated static let missed = "trip-missed"

    /// What the request holds or is about to, so the same trip isn't scheduled again and again.
    private struct Planned: Equatable {
        var check: TripCheck
        var from: String
        var to: String
    }

    private let center = UNUserNotificationCenter.current()
    private var planned: Planned?
    /// One change at a time, in the order they were made.
    private var last: Task<Void, Never>?

    /// The two answers, in the app's language. `Missed it` opens the app.
    static var category: UNNotificationCategory {
        let lang = EngineLanguage.current
        return UNNotificationCategory(
            identifier: identifier,
            actions: [
                UNNotificationAction(identifier: made, title: TripCheck.made(lang: lang)),
                UNNotificationAction(identifier: missed, title: TripCheck.missed(lang: lang), options: [.foreground]),
            ],
            intentIdentifiers: [])
    }

    /// Follows the running trip: its boat's check while that boat is still to
    /// leave, and none once the trip ended before it left (`Stop`, a swipe).
    /// After the departure the request stands as scheduled.
    /// Flow: docs/flows/trip-check.md#keep-it-with-the-trip
    func follow(_ model: AppModel) {
        // A pinned clock's boat never leaves.
        guard model.config.fixedNow == nil else { return }
        // Switched off (docs/domain/content-packs.md): one that an earlier start scheduled goes too.
        guard AppContent.settings.tripCheck else {
            cancel()
            return
        }
        let m = model.liveMoment
        guard let trip = LiveActivities.running.first(where: { $0.content.state.follow.trip != nil }) else {
            change { [weak self] in
                self?.planned = nil
                await Self.withdraw(before: m.now.addingTimeInterval(m.offset))
            }
            return
        }
        let a = trip.attributes
        let state = trip.content.state
        guard m.now < state.face.departure,
            let board = LiveActivities.board(a, follow: state.follow, store: model.store, now: m.now),
            let sailing = board.sailings.first(where: { $0.id == state.follow.sailingId })
        else { return }
        let plan = Plan(accessMinutes: a.accessMinutes, marginMinutes: a.marginMinutes, placeLabel: nil)
        let boat = Engine.evaluate(sailing, now: m.now, plan: plan)
        // Never the demo's invented prices, nor a service that stopped listing parking.
        let listed = !model.config.demo && model.parkingLink != nil
        let lot = (listed ? model.parking.saved : nil).flatMap {
            Parking.tripLot(
                model.settings, saved: $0, terminal: a.fromId, scheduled: boat.scheduled, marginMinutes: a.marginMinutes)
        }
        let facts = TripCheck.Trip(
            scheduled: boat.scheduled, departure: state.face.departure, cancelled: !boat.usable,
            stopped: state.follow.trip?.stopped, timeZone: board.timeZone, parking: lot)
        let lang = model.lang
        change { [weak self] in
            let check = await TripCheck.make(facts, now: m.now, style: m.style, lang: lang)
            await self?.plan(check.map { Planned(check: $0, from: a.fromId, to: a.toId) }, zone: facts.timeZone, offset: m.offset)
        }
    }

    /// Schedules `next` unless it already is; nil takes the pending one back.
    private func plan(_ next: Planned?, zone: String, offset: TimeInterval) async {
        guard let next else {
            planned = nil
            center.removePendingNotificationRequests(withIdentifiers: [Self.identifier])
            return
        }
        guard next != planned else { return }
        // Not scheduled (no permission yet, or the system refused): the next look tries again.
        planned = nil
        guard ReminderScheduler.allows(await center.notificationSettings().authorizationStatus),
            (try? await center.add(Self.request(next.check, from: next.from, to: next.to, zone: zone, offset: offset))) != nil
        else { return }
        planned = next
    }

    /// A new trip: the last one's question goes.
    func dismiss() { center.removeDeliveredNotifications(withIdentifiers: [Self.identifier]) }

    /// Reset: nothing is asked, whether the boat has left or not.
    func clear() {
        dismiss()
        cancel()
    }

    /// Takes the pending request back, whether the boat has left or not.
    private func cancel() {
        change { [weak self] in
            self?.planned = nil
            UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [Self.identifier])
        }
    }

    private func change(_ work: @escaping @MainActor () async -> Void) {
        let previous = last
        last = Task {
            await previous?.value
            await work()
        }
    }

    /// Takes the pending request back unless its boat left by `instant` (the real clock's).
    private static func withdraw(before instant: Date) async {
        let center = UNUserNotificationCenter.current()
        let pending = await center.pendingNotificationRequests().first { $0.identifier == identifier }
        guard let leaves = pending?.content.userInfo["departure"] as? TimeInterval, instant.timeIntervalSince1970 < leaves else { return }
        center.removePendingNotificationRequests(withIdentifiers: [identifier])
    }

    /// `offset`: how far the real clock, which the OS counts on, is ahead of the app's.
    nonisolated static func request(
        _ check: TripCheck, from: String, to: String, zone: String, offset: TimeInterval
    ) -> UNNotificationRequest {
        let content = UNMutableNotificationContent()
        content.title = check.title
        content.body = check.body ?? ""
        content.sound = .default
        content.categoryIdentifier = identifier
        content.threadIdentifier = identifier
        let at = check.at.addingTimeInterval(offset)
        content.userInfo = [
            "from": from, "to": to, "departure": check.departure.addingTimeInterval(offset).timeIntervalSince1970,
        ]
        return UNNotificationRequest(identifier: identifier, content: content, trigger: ReminderScheduler.trigger(at: at, zone: zone))
    }
}

extension AppModel {
    /// `Missed it`, or a tap on the question: the answer for the trip's own
    /// two terminals, which names the next boat. `Made it` opens nothing.
    /// Flow: docs/flows/trip-check.md#take-the-answer
    func openTripCheck(from: String, to: String) {
        mainTab = .next
        presentedSheet = nil
        show(from: from, to: to)
    }
}
#endif
