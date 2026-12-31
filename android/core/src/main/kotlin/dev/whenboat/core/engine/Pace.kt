// The time to the terminal (docs/domain/commute-model.md section 3): the
// rider's pace as a percentage on the estimate, never below the floor; the
// way of getting there; and the usual time, learned from earlier estimates.
// Pure functions that take today's band values as inputs. Pinned by
// service/fixtures/pace/cases.json (floor, percent, pace, paceEffect, mode,
// beyondWalk, usual).
//
// The tunable choices live in one place each: [PaceSteps], [GettingThere]
// and [PaceTuning]. Changing one edits those, not the rules.
package dev.whenboat.core.engine

import java.time.Instant

/** The pinned tuning (service/fixtures/pace/cases.json `constants`). */
object PaceTuning {
    const val AGE_PAD_MINUTES = TravelTuning.AGE_PAD_MINUTES

    /** The time to the terminal before anything is typed or learned. */
    const val DEFAULT_MINUTES = 10

    /** The short list `Time to the terminal` offers. */
    @Suppress("MagicNumber") // The list is the constant.
    val TYPED_CHOICES = listOf(5, 10, 15, 20, 30, 45, 60)

    /** The usual time is the longest of this many dates, and replaces a typed time only once they exist. */
    const val USUAL_DATES = 5

    /**
     * `Arrive early` on a new install or Reset (WhenBoat). A 0 stored at settings v7 becomes the
     * default once (`SettingsMigrations.v7ToV8`); any other stored value is kept.
     */
    const val BUFFER_DEFAULT_MINUTES = 5

    /** Woodstock's own: its short shuttle needs little, so 2. */
    const val WOODSTOCK_BUFFER_DEFAULT_MINUTES = 2
    const val BUFFER_MIN_MINUTES = 0
    const val BUFFER_MAX_MINUTES = 30
    const val HERE_HORIZON_MINUTES = 90L
    const val HOLD_KEEP_MINUTES = 15L

    /** The middle pace, and what a step id this build doesn't know means. */
    const val FULL_PERCENT = 100
}

/** One pace choice. [id] is stored; [percent] scales the estimate; [label] and [line] are UI copy. */
data class PaceStep(
    val id: String,
    val percent: Int,
    val label: String,
    val line: String,
    val isDefault: Boolean = false,
)

/**
 * Three pace steps (commute-model.md "Pace"). The arithmetic is pinned per
 * percent, so other steps are an edit to this table alone.
 */
object PaceSteps {
    val ALL =
        listOf(
            PaceStep("quick", percent = 80, label = "I'm quick", line = "I get going and don't hang about."),
            PaceStep("usual", percent = 100, label = "About right", line = "WhenBoat's estimate suits me.", isDefault = true),
            PaceStep("unhurried", percent = 125, label = "I need a few more minutes", line = "Stairs, bags, kids or a slow elevator."),
        )

    /** The step a rider who never opens Settings has. */
    val DEFAULT: PaceStep = ALL.first { it.isDefault }

    /** The step's percent; an id this build doesn't know is 100%. */
    fun percent(id: String?): Int = ALL.firstOrNull { it.id == id }?.percent ?: PaceTuning.FULL_PERCENT

    /** [ALL] with labels and lines in [lang] (Settings → Your pace). */
    fun inLanguage(lang: String = ENGLISH): List<PaceStep> =
        ALL.map { it.copy(label = tr(lang, "pace.${it.id}.label"), line = tr(lang, "pace.${it.id}.line")) }
}

/**
 * The way of getting there: start at walk, never assume a car. [label] and
 * [line] are UI copy. A stored value this build doesn't know is [Walk]. Four
 * explicit choices: `Walk or drive` (`auto`) was removed in 1.1; a stored
 * `auto` is migrated to walk once (the app's settings migration) and reads
 * as walk here.
 */
enum class GettingThere(
    val wire: String,
    val label: String,
    val line: String?,
) {
    Walk("walk", "Walk", null),
    Bike("bike", "Bike", null),
    Drive("drive", "Drive", null),
    Other("other", "Custom time", "You choose the time."),
    ;

    val isDefault: Boolean get() = this == DEFAULT

    /** [label] in [lang]. */
    fun label(lang: String = ENGLISH): String = tr(lang, "gettingThere.$wire.label")

    /** [line] in [lang], or null. */
    fun line(lang: String = ENGLISH): String? = line?.let { tr(lang, "gettingThere.$wire.line") }

    /** Whether an estimate in [mode] is one this setting can give. */
    fun gives(mode: TravelMode): Boolean =
        when (this) {
            Walk -> mode == TravelMode.Walk
            Bike -> mode == TravelMode.Bike
            Drive -> mode == TravelMode.Drive
            Other -> false
        }

    companion object {
        val DEFAULT = Walk

        fun of(wire: String?): GettingThere = entries.firstOrNull { it.wire == wire } ?: DEFAULT

        /**
         * The way of getting to one terminal (pace `gettingThereFor`): the
         * terminal's own choice ([own]), else the app-wide setting, the
         * default. A terminal's own value this build doesn't know (`auto`
         * included) is the walk, never the default.
         * Flow: docs/flows/time-to-terminal.md#read-the-way-for-this-terminal
         */
        fun forTerminal(
            own: String?,
            default: GettingThere,
        ): GettingThere = if (own == null) default else of(own)

        /** `From {terminal}`: which terminal Settings' `Getting there` applies to (pace `gettingThereFrom`). */
        fun fromLabel(
            terminalName: String,
            lang: String = ENGLISH,
        ): String = tr(lang, "gettingThere.from", "terminal" to terminalName)
    }
}

/** What the pace scales: the estimate's upper bound and the floor it never drops below. */
data class PaceEstimate(
    val hiMinutes: Int,
    val floorMinutes: Int,
)

/**
 * A band as the pace functions take it: travelBand's minutes plus the three
 * outputs section 3 adds. In memory only, redacted like [Band].
 */
data class PaceBand(
    val loMinutes: Int,
    val hiMinutes: Int,
    val reachMinutes: Int,
    val floorMinutes: Int,
    /** Accuracy ≤ 30 m. */
    val precise: Boolean,
    /** An agreeing previous band at least 20 s older. */
    val agrees: Boolean,
    val observedAt: Instant,
    /** Narrowed by the router's answer ([exactBand]). */
    val exact: Boolean = false,
) {
    /** A ≤ 30 m fix that agrees with one at least 20 s older. */
    val firm: Boolean get() = precise && agrees

    val estimate: PaceEstimate get() = PaceEstimate(hiMinutes, floorMinutes)

    override fun toString(): String = "PaceBand(redacted)"
}

/** [bandFloor]'s inputs: the band's parts, and the pads the table and the rider added to its upper bound. */
data class FloorParts(
    val mode: TravelMode,
    val loMinutes: Int,
    val hiMinutes: Int,
    val reachMinutes: Int,
    val crossingDelayMinutes: Int,
    val approachDelayMinutes: Int,
    /** The parking minutes the band's upper bound used (the rider's, or the table's); a walk has none. */
    val parkingMinutes: Int?,
    /** The terminal's minute to wheel a bike aboard (bike only). */
    val bikeBoardingMinutes: Int? = null,
)

/**
 * Everything a fast rider can't beat: the fix's age, the crossing delay,
 * for a bike the minute to wheel it aboard and, for a drive, parking and the
 * approach. Never above the upper bound.
 * Flow: docs/flows/time-to-terminal.md#scale-by-pace
 */
fun bandFloor(parts: FloorParts): Int =
    when (parts.mode) {
        TravelMode.Drive -> {
            minOf(
                parts.hiMinutes,
                parts.reachMinutes + (parts.parkingMinutes ?: 0) + PaceTuning.AGE_PAD_MINUTES + parts.approachDelayMinutes,
            )
        }

        TravelMode.Bike -> {
            minOf(
                parts.hiMinutes,
                parts.reachMinutes + (parts.bikeBoardingMinutes ?: 0) + PaceTuning.AGE_PAD_MINUTES + parts.crossingDelayMinutes,
            )
        }

        else -> {
            minOf(parts.hiMinutes, parts.loMinutes + PaceTuning.AGE_PAD_MINUTES + parts.crossingDelayMinutes)
        }
    }

/** `⌈hi × percent / 100⌉`: the scaled upper bound before the floor, always rounded up. */
private fun scaled(
    band: PaceEstimate,
    percent: Int,
): Int = ceilDiv(band.hiMinutes.toLong() * percent, PaceTuning.FULL_PERCENT.toLong()).toInt()

/** The floor won: it is above the scaled upper bound. */
internal fun floorWon(
    band: PaceEstimate,
    percent: Int,
): Boolean = band.floorMinutes > scaled(band, percent)

/** `max(floor, ⌈hi × percent / 100⌉)`: always rounded up, never below the floor. */
fun scaleMinutes(
    band: PaceEstimate,
    percent: Int,
): Int = maxOf(band.floorMinutes, scaled(band, percent))

/**
 * [scaleMinutes] at the percent of the step [pace].
 * Flow: docs/flows/time-to-terminal.md#scale-by-pace
 */
fun pacedMinutes(
    band: PaceEstimate,
    pace: String?,
): Int = scaleMinutes(band, PaceSteps.percent(pace))

/**
 * What the pace does to the estimate in hand, for the footer under `Your
 * pace`: `From here now: 21 min → 17 min.`, or `→ at least 14 min.` when the
 * floor won. Null with no band, and at 100% (nothing to compare).
 */
fun paceEffect(
    band: PaceEstimate?,
    pace: String?,
    lang: String = ENGLISH,
): Spoken? {
    val percent = PaceSteps.percent(pace)
    if (band == null || percent == PaceTuning.FULL_PERCENT) return null
    val n = scaleMinutes(band, percent)
    val which = if (floorWon(band, percent)) "effectAtLeast" else "effect"
    val params = mapOf("hi" to band.hiMinutes, "n" to n)
    return Spoken(trMap(lang, "pace.$which", params), trMap(lang, "pace.spoken.$which", params))
}

/** [chooseMode]'s answer: the estimate to use ([mode] null: none). */
data class ModeChoice(
    val mode: TravelMode?,
)

/**
 * Which estimate the setting gives. [walkHiMinutes], [driveHiMinutes] and
 * [bikeHiMinutes] are the usable bands' upper bounds, unscaled, or null.
 * Each setting reads its own band and never another: WhenBoat never assumes
 * a car, so `walk` never drives however long the walk; Bike uses the bike
 * band or none, never the walk or the drive figure; Drive never falls back
 * to the walk.
 * Flow: docs/flows/time-to-terminal.md#read-the-way-for-this-terminal
 */
fun chooseMode(
    setting: GettingThere,
    walkHiMinutes: Int?,
    driveHiMinutes: Int?,
    bikeHiMinutes: Int? = null,
): ModeChoice =
    ModeChoice(
        when (setting) {
            GettingThere.Walk -> TravelMode.Walk.takeIf { walkHiMinutes != null }
            GettingThere.Bike -> TravelMode.Bike.takeIf { bikeHiMinutes != null }
            GettingThere.Drive -> TravelMode.Drive.takeIf { driveHiMinutes != null }
            GettingThere.Other -> null
        },
    )

enum class BeyondWalkSource(
    val wire: String,
) {
    Usual("usual"),
    DriveFloor("driveFloor"),
}

data class BeyondWalk(
    val minutes: Int,
    val source: BeyondWalkSource,
)

/**
 * Beyond the walk table (the walk setting, no usable walk band, a usable
 * drive band): the usual time, raised to the paced drive figure when that is
 * longer. The drive figure can only add time; a tie is the usual time.
 * Not called by the app: [unbandedBasis] compares the same paced figure with the hold.
 * Flow: docs/flows/time-to-terminal.md#know-when-its-too-far
 */
fun beyondWalkBasis(
    usual: Int,
    driveBand: PaceEstimate,
    pace: String?,
): BeyondWalk {
    val drive = pacedMinutes(driveBand, pace)
    return if (drive > usual) BeyondWalk(drive, BeyondWalkSource.DriveFloor) else BeyondWalk(usual, BeyondWalkSource.Usual)
}

/** One terminal's time settings: a time the rider chose (or migration carried over), and whether they get there their own way. */
data class TerminalTiming(
    val typedMinutes: Int? = null,
    val ownTime: Boolean = false,
    /** The terminal's own way of getting there; null reads the default. */
    val gettingThere: String? = null,
)

/** What [usualMinutes] reads of the settings. [locationOn] is the rider's wish AND the OS grant ([setupState]). */
data class TimingSettings(
    val locationOn: Boolean,
    /** The default way of getting there, for a terminal with no choice of its own. */
    val gettingThere: GettingThere = GettingThere.DEFAULT,
    val terminals: Map<String, TerminalTiming> = emptyMap(),
)

enum class UsualSource(
    val wire: String,
) {
    Typed("typed"),
    Default("default"),
    Learned("learned"),
}

/**
 * The usual time to a terminal. [mode] is the learned estimate's, else null.
 * [pastDate]: a learned time the dates before today alone give too (false
 * for typed and default, and for a number resting on today's looks alone).
 * The footnote reads `Your usual …` only with it.
 */
data class UsualTime(
    val minutes: Int,
    val source: UsualSource,
    val mode: TravelMode?,
    val pastDate: Boolean = false,
)

/** The most recent dates (at most five) with an estimate from [terminal] in a mode the setting gives, and their entries. */
private fun learnedDates(
    terminal: String,
    setting: GettingThere,
    memory: List<TripEntry>,
): Pair<List<String>, List<TripEntry>> {
    val qualifying = memory.filter { it.from == terminal && it.est != null && setting.gives(it.est.mode) }
    val dates =
        qualifying
            .map { it.date }
            .distinct()
            .sortedDescending()
            .take(PaceTuning.USUAL_DATES)
    return dates to qualifying.filter { it.date in dates }
}

/** The longest estimate among [entries]: the largest hi, equal hi the larger floor. */
private fun longestOf(entries: List<TripEntry>): TripEstimate? =
    entries.mapNotNull { it.est }.maxWithOrNull(compareBy({ it.hi }, { it.floor }))

/**
 * `T`, the time to [terminal] when there is no estimate from here. The
 * rider's own number where they chose one (their own way there, or location
 * off and a typed time); else the longest estimate of their last five dates
 * at their pace, which until five dates exist can only raise the typed or
 * default time (a tie keeps it). [now] in [timeZone] dates today as
 * recordLook dates a look: a learned time is [UsualTime.pastDate] only when
 * the dates before today alone give it too, in the same mode. Pinned by
 * pace `usual`.
 * Flow: docs/flows/time-to-terminal.md#know-the-usual-time
 */
@Suppress("LongParameterList") // The fixture's inputs: terminal, settings, memory, pace, and the clock's now in the terminal's zone.
fun usualMinutes(
    terminal: String,
    settings: TimingSettings,
    memory: List<TripEntry>,
    pace: String?,
    now: Instant,
    timeZone: String,
): UsualTime {
    val timing = settings.terminals[terminal]
    val typed = timing?.typedMinutes
    val base = UsualTime(typed ?: PaceTuning.DEFAULT_MINUTES, if (typed != null) UsualSource.Typed else UsualSource.Default, null)
    // The way of getting to THIS terminal: its own choice, else the default.
    val setting = GettingThere.forTerminal(timing?.gettingThere, settings.gettingThere)
    val ownWay = timing?.ownTime == true || setting == GettingThere.Other
    val chosen = !settings.locationOn && typed != null
    // The rider's own number (their own way there, or a typed time with location off): no date counts.
    val (dates, entries) = if (ownWay || chosen) Pair(emptyList(), emptyList()) else learnedDates(terminal, setting, memory)
    val est = longestOf(entries) ?: return base
    val minutes = pacedMinutes(PaceEstimate(est.hi, est.floor), pace)
    // Today's looks count toward the number; `Your usual` needs the dates before today to give it too, in the same mode.
    val today = localDate(now, timeZone)
    val past = longestOf(entries.filter { it.date < today })
    val pastGives = past != null && past.mode == est.mode && pacedMinutes(PaceEstimate(past.hi, past.floor), pace) == minutes
    val learned = UsualTime(minutes, UsualSource.Learned, est.mode, pastDate = pastGives)
    // With five dates the learned time replaces a typed or default one, shorter or not (commute-model.md section 3).
    return if (dates.size >= PaceTuning.USUAL_DATES || learned.minutes > base.minutes) learned else base
}
