#if os(iOS)
import ActivityKit
import Foundation
import WhenBoatKit

/// The Live Activity for one dated sailing the rider is catching
/// (docs/domain/live-activity.md). Local updates only: no push token, no
/// server. Every word comes from `LiveContent.make` (WhenBoatKit); the views
/// lay it out. The content state is `LiveActivityState`: the engine's content
/// and fallback, the follow state the next call needs, and the demo offset.
struct CatchActivityAttributes: ActivityAttributes {
    typealias ContentState = LiveActivityState

    /// The reminder key (`region|date|trip|origin`) of the boat the rider
    /// picked: one activity per dated sailing and boarding terminal, shared
    /// with its leave alert. It stays when the activity follows the next boat.
    var key: String
    var fromId: String
    var toId: String
    /// Woodstock's `Towards Oakland` (a UI label, as its widgets show); nil in
    /// WhenBoat, which shows the engine's route.
    var routeLabel: String?
    /// The activity's own minutes (`T`, `M`): the armed alert's, or the reminder sheet's.
    var accessMinutes: Int
    var marginMinutes: Int
    /// The rider's pace step and way of getting there when it started (a trip's claims use them).
    var pace: String
    var mode: String
    /// The way of getting there its minutes are for (`GettingThere`), drawn
    /// beside the leave time. Unlike `mode` it keeps `Custom time` apart from
    /// a walk. Nil in an activity started by an older build: no symbol.
    var way: String?
    var variant: String
    /// A leave alert started it, so it gives way to a sooner alert's and to
    /// what the rider starts (`LiveActivityPlanner.turn`). Nil: the rider
    /// started it, or an older build did.
    var byAlert: Bool?

    var liveVariant: LiveVariant { LiveVariant(rawValue: variant) ?? .whenboat }
    var gettingThere: GettingThere? { way.flatMap(GettingThere.init(rawValue:)) }
    var travelMode: TravelMode { TravelMode(rawValue: mode) ?? .walk }
}
#endif
