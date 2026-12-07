// Which product this build is: WhenBoat, or "Woodstock by WhenBoat", the slim
// companion for the Oakland–Alameda Water Shuttle (docs/design/woodstock.md).
// Both are this one app (Gradle flavor dimension "variant"): the same engine,
// fixtures, bundled timetable and API, through the same code. What differs
// lives in the flavor's own source set (src/whenboat, src/woodstock); the
// shared code only asks this enum the few questions below, and the flavor's
// variant/VariantUi.kt which routes the product shows (variantRoutes).
package dev.whenboat.app

import dev.whenboat.core.engine.AccessTo

enum class Variant(
    /** The Gradle product flavor (BuildConfig.FLAVOR). */
    val flavor: String,
    /**
     * The scheme of the app's own links (`whenboat://sailing/…`). Woodstock's
     * are explicit intents only: it claims no scheme and no https host.
     */
    val linkScheme: String,
    /**
     * Whether `https://whenboat.com/board…` and `/sailing/…` links open the
     * app (WhenBoat's verified host). Woodstock claims no host, and refuses
     * these links in an explicit intent too.
     */
    val webLinks: Boolean,
    /**
     * WhenBoat's commute surfaces: commutes, the commute heads-up, app
     * shortcuts, the Quick Settings tile and the live countdown. Not in
     * Woodstock v1 (docs/design/woodstock.md, "Not in v1").
     */
    val commuteSurfaces: Boolean,
    /**
     * Where the browsing minutes take the rider: WhenBoat's one generic value
     * to any `terminal`; Woodstock's own time to each `dock` (the footnote's
     * `8 min to the dock`, and minutes of the rider's own for location).
     */
    val accessTo: AccessTo,
    /**
     * The timetable arrival on main rows and timetable rows (`leave 5:00 ·
     * arrives 5:45`) and the boat you're on (`departed · arrives 5:45`),
     * docs/domain/commute-model.md section 4. Woodstock leaves both out by
     * layout: its ride is 7 minutes (owner question 9).
     */
    val arrivals: Boolean,
) {
    WhenBoat("whenboat", "whenboat", webLinks = true, commuteSurfaces = true, accessTo = AccessTo.Terminal, arrivals = true),
    Woodstock("woodstock", "woodstock", webLinks = false, commuteSurfaces = false, accessTo = AccessTo.Dock, arrivals = false),
    ;

    companion object {
        val current: Variant = entries.firstOrNull { it.flavor == BuildConfig.FLAVOR } ?: WhenBoat
    }
}
