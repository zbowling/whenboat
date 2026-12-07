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
