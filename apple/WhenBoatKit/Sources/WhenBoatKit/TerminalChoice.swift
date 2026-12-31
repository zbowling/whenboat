import Foundation

/// What the terminal pickers list and select: the picker on a stop, the first
/// run's list, the watch's lists and Siri's. The web board's pickers follow
/// the same rules (docs/domain/commute-model.md "The one-tap override").
public enum TerminalChoice {
    /// Terminals in the order every picker lists them: by display name, in
    /// code-unit order (never by locale, like the operators' names). The
    /// catalog's own order is by id, which stopped matching the names with a
    /// second operator (`sausalito` sorts before `sf-ferry-building`).
    public static func byName(_ terminals: [Terminal]) -> [Terminal] {
        terminals.sorted { $0.name.utf16.lexicographicallyPrecedes($1.name.utf16) }
    }

    /// Where a rider can go from `from`: its listed destinations that the
    /// catalog holds, by name. Empty when `from` is unknown or lists none.
    public static func destinations(from: String, in terminals: [Terminal]) -> [Terminal] {
        guard let origin = terminals.first(where: { $0.id == from }) else { return [] }
        return byName(terminals.filter { origin.destinations.contains($0.id) })
    }
}
