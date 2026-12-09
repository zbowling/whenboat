// The view rules the three panels share for the answer panel's rail
// (docs/design/track-continuum.md §4). They are not engine outputs:
// service/fixtures/track/continuum.json `motion` pins the draw order and the
// timings, track/cases.json `motion` the bob, Apple and the web draw the same
// way, and TrackModelTest checks these against both.
package dev.whenboat.app.ui

/** The layer a glyph with [look] draws in; a departed boat is under the pier, and the resting boat counts as yours. */
fun layerOf(
    look: FootLook,
    departed: Boolean,
): TrackLayer =
    when {
        departed -> TrackLayer.Departed
        look == FootLook.Solid -> TrackLayer.Primary
        look == FootLook.Dashed || look == FootLook.Ring -> TrackLayer.PastLeave
        else -> TrackLayer.Later
    }

/** What the foot draws, as layers, back to front. */
enum class TrackLayer(
    /** Its name in continuum.json `motion.drawOrder`. */
    val wire: String,
) {
    /** The wave up to the docked boat's bow. */
    Wave("wave"),

    /** Dashed boats and rings: not for you any more. */
    PastLeave("pastLeave"),

    /** The boat that left, under the pier. */
    Departed("departed"),

    /** In front of missed and departed boats, on its `panel` halo (owner decision A, 2026-12-08). */
    Buoy("buoy"),

    /** Later options, the parked boat and beads (Woodstock's later-sailing mark). */
    Later("later"),

    /** Your boat. */
    Primary("primary"),
    Pier("pier"),

    /** The wave again from the bow on: the water runs over the pilings' feet. */
    WaveOverPilings("waveOverPilings"),
}

/** Back to front: a missed boat's hull shows on both sides of the buoy drawn over it. */
val DRAW_ORDER: List<TrackLayer> = TrackLayer.entries

/** An outline boat has no speed dash: the dash belongs to the one solid boat. */
const val OUTLINE_SPEED_DASH = false

/** Woodstock's later-sailing mark is the whole mark at 70 %. */
const val LATER_SCALE = 0.7f

/** The bob: ±1.5 dp over a 6 s sine. */
const val BOB = 1.5f
const val BOB_PERIOD = 6f

/**
 * Seconds a glyph's bob runs behind your boat's, so two boats never move in
 * lockstep: a quarter period for a dashed boat, half for a later one. Beads
 * and rings don't bob (only a tap's wobble moves them).
 */
fun bobLag(look: FootLook): Float =
    when (look) {
        FootLook.Solid -> 0f
        FootLook.Dashed, FootLook.Ring -> PAST_LEAVE_LAG
        FootLook.Outline, FootLook.Later, FootLook.Bead -> LATER_LAG
    }

/** Whether a glyph with [look] takes the ambient's bob. */
fun bobs(look: FootLook): Boolean = look != FootLook.Bead && look != FootLook.Ring

/**
 * How much of the bob a glyph takes: the later-sailing mark ([later] 1) bobs
 * by its own scale, 70 %, and by more as it cross-fades into the boat (1 → 0).
 */
fun bobScale(later: Float): Float = 1f - (1f - LATER_SCALE) * later.coerceIn(0f, 1f)

private const val PAST_LEAVE_LAG = 1.5f
private const val LATER_LAG = 3f
