import AppIntents
import Foundation
import WhenBoatKit

/// A ferry terminal from the local catalog, for Next Ferries' From and To.
struct TerminalEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Ferry terminal"
    static let defaultQuery = TerminalQuery()

    let id: String
    let name: String
    let shortName: String

    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }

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

    func suggestedEntities() async throws -> [TerminalEntity] {
        await MainActor.run { TerminalEntity.all }
    }
}

/// One of the rider's saved commutes, for When Should I Leave. Read from the
/// settings on this device; never indexed or sent anywhere.
struct CommuteEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Commute"
    static let defaultQuery = CommuteQuery()

    let id: String
    let name: String
    /// `Alameda Seaplane ⇄ San Francisco`.
    let terminals: String

    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)", subtitle: "\(terminals)") }

    @MainActor
    static var all: [Self] {
        let ctx = IntentContext.load()
        let catalog = ctx.store.terminals?.terminals ?? []
        func short(_ id: String) -> String { catalog.first { $0.id == id }?.shortName ?? id }
        return ctx.settingsStore.load().following(ctx.store.terminals).commutes.map {
            Self(id: $0.id, name: $0.name, terminals: "\(short($0.home)) ⇄ \(short($0.work))")
        }
    }
}

struct CommuteQuery: EntityQuery {
    func entities(for identifiers: [String]) async throws -> [CommuteEntity] {
        await MainActor.run { CommuteEntity.all.filter { identifiers.contains($0.id) } }
    }

    func suggestedEntities() async throws -> [CommuteEntity] {
        await MainActor.run { CommuteEntity.all }
    }
}
