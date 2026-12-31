import AppIntents
import Foundation
import WhenBoatKit

// Woodstock's two App Shortcuts (docs/design/woodstock.md
// "Lifted for Siri", docs/domain/siri.md). Its own intents, never WhenBoat's:
// no controls, no Spotlight terminals, no other phrases; its one entity is a
// direction to choose between, never indexed. Words are the
// engine's (`Voice.shuttle`, `Voice.reminded`) with the data's short names and
// the noun `ferry` until decided otherwise. Spoken only: Woodstock
// adds no new layouts, so no snippet.

/// "When's the next shuttle?": riders catch whichever boat comes next and
/// often don't say which way, so both directions, the one the app shows
/// first. Intents read no location, so the side the rider is on is unknown.
struct NextShuttleIntent: AppIntent {
    static let title: LocalizedStringResource = "When's the next shuttle?"
    static let description = IntentDescription(
        "Tells you when to leave for the next shuttle each way, using the timetable on this device.")
    static let openAppWhenRun = false

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let ctx = IntentContext.load()
        let reply = IntentAnswers.shuttle(ctx.inputs(settings: ctx.settingsStore.load()))
        return .result(dialog: IntentDialog(reply.dialog))
    }
}

/// "Remind me for the next shuttle": the leave alert for the next boat the
/// way the rider is going, as the app's `Remind me to leave` sets it; the
/// confirmation names the way. The way the app shows is only where the rider
/// went last, so with no direction given Siri asks (`Voice.whichWay`) between
/// the two (`IntentAnswers.shuttleWay`: the way from the dock the rider is
/// at, when known; intents read no location, so today it always asks). With no
/// time to the dock it opens the app on that shuttle's reminder sheet and sets
/// nothing.
struct RemindNextShuttleIntent: AppIntent {
    static let title: LocalizedStringResource = "Remind me for the next shuttle"
    static let description = IntentDescription(
        "Sets a leave alert for the next shuttle the way you choose, from the timetable on this device.")
    static let openAppWhenRun = false

    @Parameter(title: "Direction")
    var direction: ShuttleDirectionEntity?

    static var parameterSummary: some ParameterSummary { Summary("Remind me for the next shuttle \(\.$direction)") }

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog & OpensIntent {
        let ctx = IntentContext.load()
        let ways = ShuttleDirectionEntity.all(ctx)
        // No timetable: it says to open the app.
        guard !ways.isEmpty else { return await ReminderActions.result(sailingId: nil) }
        let way: ShuttleDirectionEntity
        if let direction, ways.contains(where: { $0.id == direction.id }) {
            way = direction
        } else if let known = IntentAnswers.shuttleWay(ctx.inputs(settings: ctx.settingsStore.load()), at: nil),
            let w = ways.first(where: { $0.pair == known })
        {
            way = w
        } else {
            let whichWay = Voice.sentences(ctx.lang).whichWay
            way = try await $direction.requestDisambiguation(among: ways, dialog: IntentDialog(VoiceDialog.said(whichWay)))
        }
        return await ReminderActions.result(sailingId: nil, pair: way.pair)
    }
}

/// One way across the estuary, for the remind intent to ask between: titled
/// with the engine's heard route line (`Alameda Bohol Circle to Jack London
/// Water Shuttle`), which Siri reads when it asks. Never indexed or donated.
struct ShuttleDirectionEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Direction"
    static let defaultQuery = ShuttleDirectionQuery()

    /// `from|to`.
    let id: String
    let title: String

    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }
    var pair: TripPair {
        let ends = id.split(separator: "|", maxSplits: 1).map(String.init)
        return TripPair(from: ends.first ?? "", to: ends.last ?? "")
    }

    init(from: TerminalRef, to: TerminalRef) {
        id = "\(from.id)|\(to.id)"
        title = Labels.routeLine(from: from, to: to, lang: EngineLanguage.current).spoken
    }

    /// Both ways, the one the app shows first; none before there is a timetable.
    @MainActor
    static func all(_ ctx: IntentContext) -> [Self] {
        IntentAnswers.shuttleWays(ctx.inputs(settings: ctx.settingsStore.load())).map { Self(from: $0.from, to: $0.to) }
    }
}

struct ShuttleDirectionQuery: EntityQuery {
    func entities(for identifiers: [String]) async throws -> [ShuttleDirectionEntity] {
        await MainActor.run { ShuttleDirectionEntity.all(IntentContext.load()).filter { identifiers.contains($0.id) } }
    }

    func suggestedEntities() async throws -> [ShuttleDirectionEntity] {
        await MainActor.run { ShuttleDirectionEntity.all(IntentContext.load()) }
    }
}

/// Two shortcuts of Apple's ten; every phrase names the app (`AppShortcutsTests`).
struct WoodstockShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: NextShuttleIntent(),
            phrases: [
                "When's the next shuttle in \(.applicationName)?",
                "Next shuttle in \(.applicationName)",
            ], shortTitle: "Next shuttle", systemImageName: "ferry")
        AppShortcut(
            intent: RemindNextShuttleIntent(),
            phrases: [
                "Remind me for the next shuttle in \(.applicationName)",
                "Remind me to leave for the shuttle in \(.applicationName)",
            ], shortTitle: "Remind me to leave", systemImageName: "bell")
    }

    static var shortcutTileColor: ShortcutTileColor { .navy }
}
