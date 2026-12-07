// The in-memory location state (docs/domain/travel-time.md, "What stays on
// the device" and "Engine rules"): the latest fix, its bands, the last usable
// band per terminal and mode (for `confident`), and the hold. Pure and
// immutable: every transition returns a new state. Never stored, backed up,
// restored, logged or sent: it lives only in HereSession's memory, and every
// type in it prints redacted.
package dev.whenboat.app.here

import dev.whenboat.core.engine.Band
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.Held
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.HereStatus
import dev.whenboat.core.engine.HoldEvent
import dev.whenboat.core.engine.HoldKey
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.TravelDemo
import dev.whenboat.core.engine.TravelLookup
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.bandUsable
import dev.whenboat.core.engine.holdBasis
import dev.whenboat.core.engine.travelBand
import dev.whenboat.core.model.TravelTable
import java.time.Instant

/**
 * The route a location state is for: its terminals, the way the rider gets
 * there, today's typed minutes `T` (a hold's key), whether they are the
 * rider's own for a known origin, the parking for a drive (null: the table's
 * park-and-walk) and the typed answer's `near`. Terminal ids and minutes only.
 */
data class HereRoute(
    val from: String,
    val to: String,
    val mode: TravelMode,
    val accessMinutes: Int,
    val ownMinutes: Boolean,
    val parking: Int?,
    val near: Boolean,
) {
    val key: HoldKey get() = HoldKey(from, mode, accessMinutes)

    /** Parking only changes a drive's band. */
    internal fun layer(terminal: String) = LayerKey(terminal, mode, parking.takeIf { mode == TravelMode.Drive })
}

/** One lookup's inputs besides the fix. */
internal data class LayerKey(
    val terminal: String,
    val mode: TravelMode,
    val parking: Int?,
)

/**
 * Not a data class: its string form is redacted, like the engine's Fix, Band
 * and Held. Equality isn't needed; tests read [held] and [here].
 */
class HereState private constructor(
    /** The latest fix and its demo markers (a synthetic table, an injected fix). */
    private val latest: Latest?,
    /** A fix is being taken (at most 15 s). */
    val attempting: Boolean,
    /** Why the last attempt gave no fix (`noFix`, `noTable`), until the next fix. */
    private val failure: OffReason?,
    private val lookups: Map<LayerKey, TravelLookup>,
    private val previous: Map<Pair<String, TravelMode>, Band>,
    val held: Held?,
) {
    /** The fix the bands come from, and how the demo marks them. */
    private class Latest(
        val fix: Fix,
        val demo: TravelDemo,
    )

    private val fix: Fix? get() = latest?.fix
    private val demo: TravelDemo get() = latest?.demo ?: TravelDemo()

    override fun toString(): String = "HereState(redacted)"

    private fun copy(
        latest: Latest? = this.latest,
        attempting: Boolean = this.attempting,
        failure: OffReason? = this.failure,
        lookups: Map<LayerKey, TravelLookup> = this.lookups,
        previous: Map<Pair<String, TravelMode>, Band> = this.previous,
        held: Held? = this.held,
    ) = HereState(latest, attempting, failure, lookups, previous, held)

    /** A fix is on its way. */
    fun attempting(): HereState = copy(attempting = true)

    /** The attempt ended with nothing to look up ([reason]: `noFix`, or `noTable` when there is no table). */
    fun failed(reason: OffReason): HereState = copy(attempting = false, failure = reason)

    /** The attempt was cancelled (hidden, switch off): nothing new is known. */
    fun stopped(): HereState = copy(attempting = false)

    /**
     * A new fix arrived: its bands replace the last fix's, which become the
     * `previous` bands for `confident`, then the lookup event.
     */
    fun located(
        fix: Fix,
        table: TravelTable?,
        route: HereRoute,
        now: Instant,
    ): HereState {
        val earlier =
            lookups.entries
                .mapNotNull { (k, v) -> (v as? TravelLookup.Found)?.let { (k.terminal to k.mode) to it.band } }
                .toMap()
        return copy(
            latest = Latest(fix, TravelDemo(table = table?.synthetic == true, location = fix.injected)),
            attempting = false,
            failure = null,
            lookups = emptyMap(),
            previous = previous + earlier,
        ).lookedUp(table, route, now)
    }

    /**
     * A lookup finished: the bands for [route]'s two terminals from the
     * current fix (computed once per terminal, mode and parking), then
     * [holdBasis] with the band to the from-terminal. Also run when the route,
     * `T`, mode or `near` changes without a new fix; holdBasis is idempotent.
     */
    fun lookedUp(
        table: TravelTable?,
        route: HereRoute,
        now: Instant,
    ): HereState {
        val f = fix
        var computed = lookups
        if (f != null) {
            listOf(route.from, route.to).distinct().forEach { t ->
                val k = route.layer(t)
                if (k !in computed) {
                    val earlier = previous[t to route.mode]?.takeIf { bandUsable(it, route.mode, now) }
                    computed = computed + (k to travelBand(table, t, route.mode, f, now, route.parking, earlier))
                }
            }
        }
        val band = (computed[route.layer(route.from)] as? TravelLookup.Found)?.band
        val hold = holdBasis(held, route.key, HoldEvent.Lookup, now, route.ownMinutes, route.near, band)
        return copy(lookups = computed, held = hold)
    }

    /** The main screen became visible: a hold more than 15 min after its band is released. */
    fun shown(
        route: HereRoute,
        now: Instant,
    ): HereState = copy(held = holdBasis(held, route.key, HoldEvent.Show, now))

    /** The current fix's band to [route]'s from-terminal while usable (the re-fix timer reads it). */
    fun usableBand(
        route: HereRoute,
        now: Instant,
    ): Band? = (lookups[route.layer(route.from)] as? TravelLookup.Found)?.band?.takeIf { bandUsable(it, route.mode, now) }

    /**
     * The engine's `here` for [route] (docs/domain/travel-time.md "Off and
     * fallbacks"): off for a mode with no table, a denied or approximate
     * grant; a usable band; `noFix`/`noTable` after an attempt with nothing
     * usable; the lookup's own reason; `pending` while the first fix comes.
     *
     * The first rows of that table (a mode with no table, denied, the device's
     * location off, approximate) are basis `T` with no here segment, so they
     * carry no hold (the engine ignores one there too: `Here.notInUse`). The hold
     * stays in memory under its own rules (a show 15 min after its band, a new
     * key, the switch off, process death) and applies again once the grant
     * and the device's location are back.
     */
    fun here(
        route: HereRoute,
        access: LocationAccess,
        now: Instant,
    ): Here {
        val mode = route.mode

        fun off(reason: OffReason) = Here(mode, HereStatus.Off, reason, held = held, demo = demo)

        fun typed(reason: OffReason) = Here(mode, HereStatus.Off, reason, held = null, demo = demo)
        val found = lookups[route.layer(route.from)]
        val other = (lookups[route.layer(route.to)] as? TravelLookup.Found)?.band
        return when {
            !mode.estimated -> typed(OffReason.NotEstimated)

            access == LocationAccess.Denied || access == LocationAccess.DeviceOff -> typed(OffReason.Denied)

            access == LocationAccess.Approximate -> typed(OffReason.Approximate)

            found is TravelLookup.Found && bandUsable(found.band, mode, now) -> band(mode, found, other)

            failure != null -> off(failure)

            found is TravelLookup.Off -> off(found.reason)

            // Expired, and a new fix is on its way: the engine ignores the band and keeps the hold.
            found is TravelLookup.Found -> band(mode, found, other)

            else -> Here(mode, HereStatus.Pending, held = held, demo = demo)
        }
    }

    private fun band(
        mode: TravelMode,
        found: TravelLookup.Found,
        other: Band?,
    ) = Here(mode, HereStatus.Band, band = found.band, other = other, held = held, demo = found.demo)

    companion object {
        /** Nothing known: the switch was just turned on, the process just started, or the state was dropped. */
        val Empty = HereState(null, false, null, emptyMap(), emptyMap(), null)
    }
}
