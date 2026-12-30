// Which product this build is: WhenBoat, or "Woodstock by WhenBoat", the slim
// companion for the Oakland–Alameda Water Shuttle (docs/design/woodstock.md).
// Both are this one app (Gradle flavor dimension "variant"): the same engine,
// fixtures, bundled timetable and API, through the same code. What differs
// lives in the flavor's own source set (src/whenboat, src/woodstock); the
// shared code only asks this enum the few questions below, and the flavor's
// variant/VariantUi.kt which routes the product shows (variantRoutes).
package dev.whenboat.app

import dev.whenboat.core.engine.AccessTo
import dev.whenboat.core.engine.PaceTuning

enum class Variant(
    /** The Gradle product flavor (BuildConfig.FLAVOR). */
    val flavor: String,
    /**
     * The scheme of the app's own links (`whenboat://sailing/…`). Woodstock's
     * are explicit intents only: it claims no scheme and no https host.
     */
    val linkScheme: String,
    /**
     * WhenBoat-only surfaces (named before the commute model; the product has
     * no named commutes): the app shortcuts (`Your trip`, `Your way back`,
     * `Remind me for the next boat`), parsing their links and the Quick
     * Settings tile's (`DeepLink`'s internal hosts), the On my way channel
     * and the legacy commute screens' demo seed. Saved commutes and the
     * commute heads-up were retired with the commute model. Not in Woodstock
     * (docs/design/woodstock.md, "Not in v1").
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
     * layout: its ride is 7 minutes (open question 9).
     */
    val arrivals: Boolean,
    /**
     * `Arrive early` for a rider with nothing stored (a new install, Reset, an
     * unreadable file, a file without the key): WhenBoat's 5; Woodstock has
     * its own 2 (docs/domain/commute-model.md, "The buffer").
     */
    val bufferDefaultMinutes: Int,
) {
    WhenBoat(
        "whenboat",
        "whenboat",
        commuteSurfaces = true,
        accessTo = AccessTo.Terminal,
        arrivals = true,
        bufferDefaultMinutes = PaceTuning.BUFFER_DEFAULT_MINUTES,
    ),
    Woodstock(
        "woodstock",
        "woodstock",
        commuteSurfaces = false,
        accessTo = AccessTo.Dock,
        arrivals = false,
        bufferDefaultMinutes = PaceTuning.WOODSTOCK_BUFFER_DEFAULT_MINUTES,
    ),
    ;

    /** The timetable's Likely boat column (docs/flows/likely-boat.md). Woodstock has one boat, and it is in the app's name. */
    val likelyBoats: Boolean get() = this == WhenBoat

    /** The parking line under the answer (docs/flows/parking.md). Woodstock never asks for it. */
    val parking: Boolean get() = this == WhenBoat

    /** How full each boat usually is (docs/flows/how-full.md). Woodstock never asks for it. */
    val howFull: Boolean get() = this == WhenBoat

    /** Where the rider leaves from and when they need to be there (docs/design/arrive-by.md). Woodstock's route is one short hop. */
    val bothEnds: Boolean get() = this == WhenBoat

    companion object {
        // The quest flavor (Meta Horizon OS) is the WhenBoat product.
        val current: Variant = entries.firstOrNull { it.flavor == BuildConfig.FLAVOR } ?: WhenBoat

        /**
         * On my way: the trip's location foreground service and its Live
         * Update (docs/domain/live-activity.md "Layer 2"). WhenBoat on phones
         * only; the Horizon OS build has no foreground location service.
         */
        val onMyWay: Boolean = current == WhenBoat && !BuildConfig.HORIZON_OS
    }
}
