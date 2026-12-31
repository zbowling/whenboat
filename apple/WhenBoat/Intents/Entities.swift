// Ferry terminals as Siri, Shortcuts and Spotlight know them, and the intent that opens one
// (docs/domain/siri.md).

import AppIntents
import CoreSpotlight
import Foundation
import WhenBoatKit

/// A ferry terminal from the local catalog: Next Ferries' From and To, the
/// "Next ferry from ‹terminal›" phrase, and Spotlight. Terminals are public
/// catalog data, the only thing WhenBoat puts in the Spotlight index (never
/// sailings, times, trips, reminders or history: docs/domain/siri.md).
struct TerminalEntity: AppEntity, IndexedEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Ferry terminal"
    static let defaultQuery = TerminalQuery()

    let id: String
    let name: String
    let shortName: String

    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }

    /// What Spotlight matches: the terminal's names, nothing about the rider.
    var attributeSet: CSSearchableItemAttributeSet {
        let set = defaultAttributeSet
        set.displayName = name
        set.alternateNames = [shortName]
        set.keywords = [shortName, "ferry", "terminal"]
        return set
    }

    init(_ t: Terminal) {
        id = t.id
        name = t.name
        shortName = t.shortName
    }

    @MainActor
    static var all: [Self] { (IntentContext.load().store.terminals?.terminals ?? []).map(Self.init) }
}

struct TerminalQuery: EntityStringQuery {
    func entities(for identifiers: [String]) async throws -> [TerminalEntity] {
        await MainActor.run { TerminalEntity.all.filter { identifiers.contains($0.id) } }
    }

    func entities(matching string: String) async throws -> [TerminalEntity] {
        await MainActor.run {
            TerminalEntity.all.filter {
                $0.name.localizedCaseInsensitiveContains(string) || $0.shortName.localizedCaseInsensitiveContains(string)
            }
        }
    }

    /// Also the phrase parameter's values ("Next ferry from Larkspur").
    func suggestedEntities() async throws -> [TerminalEntity] {
        await MainActor.run { TerminalEntity.all }
    }
}

/// Spotlight's terminal result: opens the app on that terminal, to the other
/// end the engine picks for "from" (`IntentAnswers.openPair`). It only
/// navigates, like a URL: never a pick, a trip or location.
struct OpenTerminalIntent: OpenIntent {
    static let title: LocalizedStringResource = "Open terminal"
    static let description = IntentDescription("Opens WhenBoat on the boats from this terminal.")

    @Parameter(title: "Terminal")
    var target: TerminalEntity

    init() {}
    init(target: TerminalEntity) { self.target = target }

    @MainActor
    func perform() async throws -> some IntentResult {
        let ctx = IntentContext.load()
        if let pair = IntentAnswers.openPair(target.id, ctx.inputs(settings: ctx.settingsStore.load())) {
            IntentOpen.request(.board(pair))
        }
        return .result()
    }
}

/// The terminals in Spotlight and the phrase parameter's values, refreshed
/// when the catalog changes (at launch, and after new data). Never in demo
/// mode: the index belongs to the rider's real timetable.
@MainActor
enum TerminalIndex {
    private static var indexed: [String]?

    static func update(_ catalog: TerminalCatalog?, demo: Bool) async {
        guard let terminals = catalog?.terminals else { return }
        let ids = terminals.map { "\($0.id)|\($0.name)|\($0.shortName)" }
        guard ids != indexed else { return }
        indexed = ids
        WhenBoatShortcuts.updateAppShortcutParameters()
        guard !demo else { return }
        let index = CSSearchableIndex.default()
        try? await index.deleteAppEntities(ofType: TerminalEntity.self)
        try? await index.indexAppEntities(terminals.map(TerminalEntity.init))
    }
}
