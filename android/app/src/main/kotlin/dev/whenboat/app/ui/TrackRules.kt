// The view rules the two apps share for the answer panel's track (DRAFT spec
// docs/design/studies/motion/spec-draft.md §2.4, §3.2, §7, §8). They are not
// engine outputs: service/fixtures/track/cases.json `motion` pins them, Apple's
// TrackScene has the same ones, and TrackModelTest checks these against the
// fixture, so both apps draw and move the same way.
package dev.whenboat.app.ui

import dev.whenboat.core.engine.BoatRole

/** How a sailing's role on the track is drawn (spec §2.4). */
fun lookOf(role: BoatRole): BoatLook =
    when (role) {
        BoatRole.Primary -> BoatLook.Solid
        BoatRole.PastLeave -> BoatLook.Outline
        BoatRole.Next -> BoatLook.Later
    }

/** What the foot draws, as layers. */
enum class TrackLayer {
    /** The wave up to the docked boat's bow. */
    Wave,
    Buoy,
    Boats,
    Pier,

    /** The wave again from the bow on: the water runs over the pilings' feet. */
    WaveOverPilings,
}

/**
 * Back to front (the glyph board's rule): the buoy is behind the boats, so a
 * boat past your leave time passes in front of it.
 */
val DRAW_ORDER: List<TrackLayer> =
    listOf(TrackLayer.Wave, TrackLayer.Buoy, TrackLayer.Boats, TrackLayer.Pier, TrackLayer.WaveOverPilings)

/** Back to front among the boats; a boat that is leaving draws with the `pastLeave` ones. */
val BOAT_ORDER: List<BoatRole> = listOf(BoatRole.Next, BoatRole.PastLeave, BoatRole.Primary)

/** Where a glyph with [look] draws among the boats (0 at the back); [leaving] boats draw with the outlines. */
fun boatLayer(
    look: BoatLook,
    leaving: Boolean,
): Int = BOAT_ORDER.indexOfFirst { lookOf(it) == if (leaving) BoatLook.Outline else look }

/** An outline boat has no speed dash (spec §2.4): the dash belongs to the one solid boat. */
const val OUTLINE_SPEED_DASH = false

/** Woodstock's later-sailing mark is the whole mark at 70 %. */
const val LATER_SCALE = 0.7f

/** The bob: ±1.5 dp over a 6 s sine (spec §7). */
const val BOB = 1.5f
const val BOB_PERIOD = 6f

/** Seconds a boat's bob runs behind the solid boat's: a quarter period for an outline, half for the later mark. */
fun bobLag(look: BoatLook): Float =
    when (look) {
        BoatLook.Solid -> 0f
        BoatLook.Outline -> PAST_LEAVE_LAG
        BoatLook.Later -> LATER_LAG
    }

/**
 * How much of the bob a glyph takes: the later-sailing mark ([later] 1) bobs
 * by its own scale, 70 %, and by more as it cross-fades into the boat (1 → 0).
 */
fun bobScale(later: Float): Float = 1f - (1f - LATER_SCALE) * later.coerceIn(0f, 1f)

/** A `pastLeave` boat bobs a quarter period (1.5 s of 6 s) behind; Woodstock's later mark half a period. */
private const val PAST_LEAVE_LAG = 1.5f
private const val LATER_LAG = 3f
