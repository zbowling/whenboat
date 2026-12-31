import Foundation

/// What the terminal pickers list and select: the picker on a stop, the first
/// run's list, the watch's lists and Siri's. The web board's pickers follow
/// the same rules.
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

    /// The destination to select once `from` is chosen: `current` while
    /// `from` still goes there; otherwise the only destination when there is
    /// exactly one (every Golden Gate Ferry terminal goes only to the Ferry
    /// Building); otherwise none (`""`), so the picker shows its placeholder
    /// and nothing can be shown or saved for a pair no boat serves. A `from`
    /// the catalog doesn't hold (a saved terminal that is gone, or no
    /// catalog yet) changes nothing.
    public static func destination(_ current: String, from: String, in terminals: [Terminal]) -> String {
        guard terminals.contains(where: { $0.id == from }) else { return current }
        let offered = destinations(from: from, in: terminals)
        if offered.contains(where: { $0.id == current }) { return current }
        return offered.count == 1 ? offered[0].id : ""
    }
}
