import Foundation

// Ranks the terminals near a rider, by their walk and drive or by the straight line
// (docs/domain/commute-model.md "Closest terminal").

extension NearGeometry {
    /// The straight line in millimetres, for ordering rivals.
    func crowCeilRank(_ t: NearTerminal) -> Int64 { crowMm(t) ?? Int64.max }

    /// A candidate's order: the smaller walk `hiMax`, then the smaller drive
    /// `hiMax`; a terminal with no value sorts after every terminal with one.
    func reachRank(_ t: NearTerminal) -> [Int] { [disc(t, .walk).hiMax ?? Int.max, disc(t, .drive).hiMax ?? Int.max] }

    /// `nearYou`'s order: `min(⌈walk hiMax × 3 / 4⌉, drive hiMax)` minutes
    /// (walk cells are 50 m), then walk `hiMax`; `Int.max` for no value.
    func wayRank(_ t: NearTerminal) -> [Int] {
        let walk = disc(t, .walk).hiMax
        let walkMinutes = walk.map { Int(Travel.ceilDiv(Int64($0) * 3, 4)) } ?? Int.max
        return [min(walkMinutes, disc(t, .drive).hiMax ?? Int.max), walk ?? Int.max]
    }
}
