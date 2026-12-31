import Foundation

// Turns the travel table's cells and the straight line into minutes, for each way of
// getting there. Rules: docs/domain/travel-time.md "Lookup: fix → band" and
// "Lookup (bike)". Pinned by service/fixtures/travel/cases.json `lookup`.

extension Travel {
    /// `reach`, `lo` and `hi` before `lo = max(lo, reach); hi = max(hi, lo)`,
    /// and the straight line's own reach (`confident` reads it).
    static func minutes(
        _ m: TravelMode, _ t: TravelTerminal, loC: Int64, hiC: Int64, crowM: Int64, parking: Int?, pad: Int64
    ) -> (reach: Int64, lo: Int64, hi: Int64, crowReach: Int64) {
        switch m {
        case .walk:
            let crowReach = floorDiv(crowM * 3, 500)
            let reach = max(floorDiv(loC * 3, 10), crowReach)
            let lo = max(floorDiv(loC, 2), floorDiv(crowM, 100))
            return (reach, lo, ceilDiv(hiC * 3, 4) + pad + Int64(t.crossingDelayMinutes), crowReach)
        case .drive:
            let crowReach = floorDiv(crowM * 3, 5000)
            let reach = max(loC, crowReach)
            let hi = hiC + Int64(parking ?? t.parkAndWalkMinutes) + pad + Int64(t.approachDelayMinutes)
            return (reach, reach + Int64(t.dropOffMinutes), hi, crowReach)
        case .bike:
            // Parking, drop-off and the approach delay are a drive's and never read.
            let boarding = Int64(t.bikeBoardingMinutes ?? 0)
            let crowReach = floorDiv(crowM, Int64(TravelConstants.bikeCrowMetresPerMinute))
            let reach = max(loC, crowReach)
            return (reach, reach + boarding, hiC + boarding + pad + Int64(t.crossingDelayMinutes), crowReach)
        }
    }
}
