// The Live Activity's content and Android's live update (docs/domain/live-activity.md,
// "The engine: liveContent"). Pure: (board, follow, now, settings, alert?, here?, memory?)
// → { status, content, follow, memory }. No I/O, no clock. One content object
// for both layers: the countdown with no location, and a trip the rider
// started with On my way, with or without location. Pinned by
// service/fixtures/live/cases.json; TypeScript (`liveContent`, the reference)
// and Swift (`LiveContent.make`) implement the same rules.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.StopAccess
import java.time.Duration
import java.time.Instant

/** Tuning, pinned by live/cases.json `constants`. */
object LiveTuning {
    /** Last call is this long before the rider's own minutes would only just reach the boat. */
    const val LAST_CALL_MINUTES = 1L

    /** The day's last boat needs the reach to miss it by more than this before it says "can't". */
    const val LAST_BOAT_SLACK_MINUTES = TravelTuning.LAST_BOAT_SLACK_MINUTES

    /** A "can't" needs a second precise fix at least this much newer than the first. */
    const val CANNOT_SPACING_SECONDS = 20L

    /** Location stops this long after On my way. Inclusive. */
    const val TRIP_CAP_MINUTES = 90L

    /** On my way is offered only for a boat departing within this many minutes. */
    const val HERE_HORIZON_MINUTES = TravelTuning.HERE_HORIZON_MINUTES

    /** `That sailing is no longer in the timetable` is dismissed this long after it shows. */
    const val GONE_DISMISS_MINUTES = 10L
    const val ESTIMATE_FRESH_SECONDS = FRESH_ESTIMATE_SECONDS
}

enum class LiveVariant(
    val wire: String,
) {
    WhenBoat("whenboat"),
    Woodstock("woodstock"),
}

enum class RollReason(
    val wire: String,
) {
    LastCall("lastCall"),
    Cannot("cannot"),
    Cancelled("cancelled"),
}

enum class TripStopped(
    val wire: String,
) {
    Arrived("arrived"),
    LastBoat("lastBoat"),
    Cap("cap"),
}

data class LiveSettings(
    val accessMinutes: Int,
    val marginMinutes: Int,
    val mode: TravelMode,
    /** A step id of pace/cases.json `paces`: it scales the band's upper bound, never its reach. */
    val pace: String,
    val variant: LiveVariant,
    val noun: String,
    val deviceZone: String,
    val clock: ClockFormat,
    val zoneNamer: ZoneNamer = DefaultZoneNamer,
    /** The language of every line (docs/localization.md). */
    val lang: String = ENGLISH,
)

data class LiveRoll(
    val from: String,
    val to: String,
    val reason: RollReason,
)

data class LiveBoat(
    val scheduledDeparture: Instant,
    /** The earliest leave-by shown for this boat (never later). */
    val floor: Instant?,
)

data class LiveTrip(
    val startedAt: Instant,
    val located: Boolean,
    val stopped: TripStopped? = null,
)

/** What the caller keeps with the activity and passes back each call. */
data class LiveFollow(
    /** The boat the rider picked; never changes (except a re-key). */
    val picked: String,
    /** The boat followed now. */
    val sailingId: String = picked,
    /** Every boat named so far. */
    val boats: Map<String, LiveBoat> = emptyMap(),
    /** Latched, in order. */
    val rolls: List<LiveRoll> = emptyList(),
    /** The trip's one alert was sent. */
    val alerted: Boolean = false,
    val trip: LiveTrip? = null,
)

/** The armed alert, for the floor. */
data class LiveAlert(
    val sailingId: String,
    val fireAt: Instant,
    val accessMinutes: Int,
    val marginMinutes: Int,
    /** How long before the leave time the alert sounds. */
    val leadMinutes: Int = 0,
) {
    /** The leave time the alert is for. */
    val leaveBy: Instant get() = fireAt.plus(Duration.ofMinutes(leadMinutes.toLong()))
}

/** travelBand's minutes plus `floorMinutes`, `precise` and `agrees`. In memory only. */
data class LiveBand(
    val loMinutes: Int,
    val hiMinutes: Int,
    val reachMinutes: Int,
    val floorMinutes: Int,
    val observedAt: Instant,
    val confident: Boolean,
    val precise: Boolean,
    val agrees: Boolean,
) {
    val estimate: PaceEstimate get() = PaceEstimate(hiMinutes, floorMinutes)

    override fun toString(): String = "LiveBand(redacted)"
}

/** travel-time.md's in-memory location state without the hold; a trip with location only. */
data class LiveHere(
    val mode: TravelMode,
    val status: HereStatus,
    val offReason: OffReason? = null,
    val band: LiveBand? = null,
    val other: LiveBand? = null,
    val demo: TravelDemo = TravelDemo(),
) {
    override fun toString(): String = "LiveHere(redacted)"
}

data class LiveCannotSeen(
    val sailingId: String,
    val observedAt: Instant,
)

/** Process memory only; never in the activity's content. */
data class LiveMemory(
    val cannotSeen: LiveCannotSeen? = null,
)

/** An engine string. A timed line is its lead before an OS timer to [timer]; [plain] is its form where no in-line timer can be drawn. */
data class LiveLine(
    val text: String,
    val spoken: String = text,
    val timer: Instant? = null,
    val plain: LiveLine? = null,
)

enum class LiveLayer(
    val wire: String,
) {
    Countdown("countdown"),
    Trip("trip"),
}

enum class LivePhase(
    val wire: String,
) {
    Leave("leave"),
    LeaveNow("leaveNow"),
    PastLastCall("pastLastCall"),
    OnTheWay("onTheWay"),
    AtTerminal("atTerminal"),
    Departing("departing"),
    Ended("ended"),
}

enum class LiveClaim(
    val wire: String,
) {
    None("none"),
    OnTrack("onTrack"),
    Close("close"),
    Cannot("cannot"),
    Arrived("arrived"),
}

enum class LiveGlyph(
    val wire: String,
) {
    Mark("mark"),
    Buoy("buoy"),
    Dock("dock"),
}

enum class LiveMarkKind(
    val wire: String,
) {
    LeaveBy("leaveBy"),
    BeThereBy("beThereBy"),
    Next("next"),
}

/** The big row: a headline, or a lead before an OS timer to [target]. */
data class LiveBig(
    val headline: LiveLine? = null,
    val lead: LiveLine? = null,
    val target: Instant? = null,
)

data class LiveArrival(
    val line: LiveLine,
    val at: Instant,
)

data class LiveTimer(
    val start: Instant,
    val target: Instant,
)

data class LiveCompact(
    val glyph: LiveGlyph,
    val timer: LiveTimer?,
    val text: LiveLine?,
)

data class LiveMark(
    val kind: LiveMarkKind,
    val at: Instant,
)

data class LiveProgress(
    val start: Instant,
    val end: Instant,
    val marks: List<LiveMark>,
)

/** Everything a surface draws; a fallback is one of these on its own. */
data class LiveFace(
    val layer: LiveLayer,
    val phase: LivePhase,
    val claim: LiveClaim,
    val sailingId: String,
    val ferry: LiveLine,
    val route: LiveLine,
    val big: LiveBig,
    val arrival: LiveArrival?,
    val lines: List<LiveLine?>,
    val boarding: LiveLine?,
    val compact: LiveCompact?,
    val short: LiveLine?,
    val tags: List<LiveLine>,
    val onMyWay: Boolean,
    val spoken: String,
    val leaveBy: Instant,
    val lastCall: Instant,
    val boardingFrom: Instant?,
    val beThereBy: Instant,
    val departure: Instant,
    val endAt: Instant,
    val arrivalAt: Instant?,
    val progress: LiveProgress?,
    val staleAt: Instant?,
    val nextChangeAt: Instant?,
    val dismissAt: Instant?,
)

data class LiveAlertText(
    val title: String,
    val body: String,
)

data class LiveContent(
    val face: LiveFace,
    /** Shown from `staleAt` until the next update, on every surface. */
    val fallback: LiveFace?,
    val alert: LiveAlertText?,
    val stopLocation: Boolean,
)

enum class LiveStatus(
    val wire: String,
) {
    Show("show"),
    Keep("keep"),
    End("end"),
}

/** keep: leave the activity as it is (content null). end: with content, end with it; with null, end at once. */
data class LiveResult(
    val status: LiveStatus,
    val content: LiveContent?,
    val follow: LiveFollow,
    val memory: LiveMemory,
)

private const val MINUTE_MS = 60_000L

private fun earliest(
    a: Instant?,
    b: Instant?,
): Instant? =
    if (a == null) {
        b
    } else if (b == null) {
        a
    } else {
        minOf(a, b)
    }

private fun Instant.plusMinutes(m: Long): Instant = plus(Duration.ofMinutes(m))

private fun Instant.minusMinutes(m: Long): Instant = minus(Duration.ofMinutes(m))

private fun serviceDateOf(sailingId: String) = sailingId.split(":").getOrElse(1) { "" }

private fun String.cap() = replaceFirstChar { it.uppercase() }

@Suppress("LongParameterList") // A boat's instants, one each, as the page lists them.
private class Boat(
    val sailing: Sailing,
    val e: Evaluated,
    val leaveBy: Instant,
    /** P: the departure the activity plans for. */
    val departure: Instant,
    val lastCall: Instant,
    val boardingFrom: Instant?,
    val beThereBy: Instant,
    val endAt: Instant,
    val arrivalAt: Instant?,
    /** A fresh later estimate: the timetable arrival would be early, and there is no boarding claim. */
    val later: Boolean,
    val laterExpiry: Instant?,
) {
    val id: String get() = sailing.id
    val scheduled: Instant get() = e.scheduled
    val usable: Boolean get() = e.usable
}

private class Shown(
    val status: LiveStatus,
    val content: LiveContent,
)

private class State(
    var picked: String,
    var sailingId: String,
    var boats: MutableMap<String, LiveBoat>,
    var rolls: MutableList<LiveRoll>,
    var alerted: Boolean,
    var trip: LiveTrip?,
) {
    fun freeze() = LiveFollow(picked, sailingId, boats.toMap(), rolls.toList(), alerted, trip)

    companion object {
        fun of(f: LiveFollow) = State(f.picked, f.sailingId, f.boats.toMutableMap(), f.rolls.toMutableList(), f.alerted, f.trip)
    }
}

@Suppress("TooManyFunctions", "LargeClass") // One function per engine string and per rule, as the page lists them.
private class Live(
    val board: DepartureBoard,
    val follow: State,
    val now: Instant,
    val settings: LiveSettings,
    val alert: LiveAlert?,
    val here: LiveHere?,
) {
    val tz = board.timeZone
    val today = localDate(now, tz)
    val t = settings.accessMinutes
    val m = settings.marginMinutes
    val n = settings.noun

    /** The vehicle the phrases are built on (`ferry`, Woodstock's `shuttle`). */
    val noun = Noun.of(settings.noun)
    val lang = settings.lang
    val clock = settings.clock
    val woodstock = settings.variant == LiveVariant.Woodstock
    val instants = mutableSetOf<Instant>()
    val shown = linkedMapOf<String, Instant?>()
    private val plan = Plan(accessMinutes = t, marginMinutes = m)
    private val ordered =
        board.sailings
            .map { evaluate(it, now, plan) }
            .sortedWith(compareBy<Evaluated>({ it.scheduled }, { it.sailing.id }))

    init {
        instants += midnight()
    }

    fun midnight(): Instant = nextMidnight(now, tz)

    // ── Boats ──

    fun boat(s: Sailing): Boat {
        val e = ordered.firstOrNull { it.sailing.id == s.id } ?: evaluate(s, now, plan)
        val planMinutes = (t + m).toLong()
        val saved = follow.boats[s.id]?.floor
        // An armed alert sets the floor only when it has the activity's own minutes and margin.
        val alertFloor = alert?.takeIf { it.sailingId == s.id && it.accessMinutes == t && it.marginMinutes == m }?.leaveBy
        val leaveBy = earliest(e.effectiveDeparture.minusMinutes(planMinutes), earliest(saved, alertFloor))!!
        val departure = leaveBy.plusMinutes(planMinutes)
        val lead = boardingLeadMinutes(s.routeId)
        val later = e.estimate == EstimateKind.Fresh && e.predicted != null && e.predicted > e.scheduled
        val b =
            Boat(
                sailing = s,
                e = e,
                leaveBy = leaveBy,
                departure = departure,
                lastCall = maxOf(leaveBy, departure.minusMinutes(t + LiveTuning.LAST_CALL_MINUTES)),
                boardingFrom = lead?.let { departure.minusMinutes(it.toLong()) },
                beThereBy = departure.minusMinutes(m.toLong()),
                endAt = e.retainUntil,
                arrivalAt = s.scheduledArrival?.let(::parseInstant),
                later = later,
                laterExpiry = if (later) parseInstant(s.predictionObservedAt!!).plusSeconds(FRESH_ESTIMATE_SECONDS + 1) else null,
            )
        listOfNotNull(b.leaveBy, b.lastCall, b.boardingFrom, b.beThereBy, b.departure, b.endAt).forEach { instants += it }
        instants += b.departure.minusMinutes(LiveTuning.HERE_HORIZON_MINUTES)
        return b
    }

    fun byId(id: String): Boat? = board.sailings.firstOrNull { it.id == id }?.let(::boat)

    /** The first usable sailing after [b] that departs on the same terminal-local date. */
    fun next(b: Boat): Boat? {
        val date = localDate(b.scheduled, tz)
        val i = ordered.indexOfFirst { it.sailing.id == b.id }
        return ordered
            .drop(i + 1)
            .firstOrNull { it.usable && localDate(it.scheduled, tz) == date }
            ?.let { boat(it.sailing) }
    }

    /** The first usable sailing on a later terminal-local date. */
    fun nextDay(b: Boat): Boat? {
        val date = localDate(b.scheduled, tz)
        return ordered.firstOrNull { it.usable && localDate(it.scheduled, tz) > date }?.let { boat(it.sailing) }
    }

    fun laterDate(b: Boat) = localDate(b.scheduled, tz) > today

    fun record(
        b: Boat,
        leaveBy: Instant?,
    ) {
        shown[b.id] = earliest(shown[b.id], leaveBy)
    }

    // ── Words (live-activity.md "Text") ──

    fun d(at: Instant) = clockTime(at, tz, clock)

    fun s(at: Instant) = fullTime(at, tz, clock, lang)

    /** A template in the post's language. */
    fun w(
        key: String,
        vararg params: Pair<String, Any>,
    ) = tr(lang, key, *params)

    /** `5:20 ferry` (shown), `the 5:20 PM ferry`, `The 5:20 PM ferry` (heard). */
    fun v(
        form: VehicleForm,
        time: String,
    ) = vehicle(lang, noun, form, time)

    /** `tomorrow 7:00 AM ferry`: a boat on a later date, named with its day. */
    fun dayFerry(at: Instant) = dayVehicle(noun, s(at), localDate(at, tz), today, lang)

    /** Which `Can't …` a mode says; a way the catalog doesn't word reads as the walk. */
    fun way(mode: String) = if (mode == "drive" || mode == "bike") mode else "walk"

    /** A line whose spoken form is its shown one with ` · ` as `, `. */
    fun saidLine(text: String) = LiveLine(text, said(lang, text))

    /**
     * A line about the boat, ending with its gate where the terminal has gates.
     * Flow: docs/flows/answer.md#name-the-gate
     */
    fun gated(
        b: Boat,
        line: LiveLine,
    ): LiveLine {
        val gate = b.sailing.gate ?: return line
        return LiveLine(afterGate(line.text, gate, lang), said(lang, afterGate(line.spoken, gate, lang)))
    }

    fun ferry(b: Boat): LiveLine {
        val dep = b.scheduled
        if (laterDate(b)) return LiveLine(dayFerry(dep).cap())
        return plainFerry(b)
    }

    /** The boat's own line: `5:20 ferry` (Spanish `Inicio de viaje a las 5:20`), heard `The 5:20 PM ferry`. */
    fun plainFerry(b: Boat) = LiveLine(v(VehicleForm.TIME_START, d(b.scheduled)), v(VehicleForm.THE_TIME_START, s(b.scheduled)))

    fun route(): LiveLine {
        val r = routeLine(board.from, board.to, lang)
        return LiveLine(r.text, r.spoken)
    }

    fun caption(
        b: Boat,
        dayWords: Boolean,
    ): LiveLine {
        val l = b.leaveBy
        val dep = b.scheduled
        if (dayWords && laterDate(b)) {
            return gated(b, saidLine(w("live.dayCaption", "ferry" to dayFerry(dep).cap(), "leave" to s(l))))
        }
        return gated(
            b,
            LiveLine(
                w("answer.detail.leaveBy", "leave" to d(l), "ferry" to v(VehicleForm.TIME, d(dep))),
                w("answer.spoken.leaveBy", "leave" to s(l), "ferry" to v(VehicleForm.THE_TIME, s(dep))),
            ),
        )
    }

    /** The trip's caption: `Be there by 5:15 · 5:20 ferry`, or with no buffer `For the 5:20 ferry`. */
    fun beThere(b: Boat) = gated(b, beThereNoGate(b))

    /** The same caption for a boat the rider can't make, which never says its gate. */
    fun beThereNoGate(b: Boat): LiveLine {
        val g = b.beThereBy
        val dep = b.scheduled
        if (g == b.departure) return about("live.for", b)
        return LiveLine(
            w("live.beThereByFerry", "time" to d(g), "ferry" to v(VehicleForm.TIME, d(dep))),
            w("live.spoken.beThereByFerry", "time" to s(g), "ferry" to v(VehicleForm.THE_TIME, s(dep))),
        )
    }

    fun beThereShort(b: Boat) =
        if (b.beThereBy == b.departure) {
            null
        } else {
            LiveLine(w("live.beThereBy", "time" to d(b.beThereBy)), w("live.beThereBy", "time" to s(b.beThereBy)))
        }

    fun thenLeave(
        b: Boat,
        dayPeriods: Boolean,
    ): LiveLine {
        val x: (Instant) -> String = if (dayPeriods) this::s else this::d
        return LiveLine(
            w("live.thenLeave", "ferry" to v(VehicleForm.TIME, x(b.scheduled)), "leave" to x(b.leaveBy)),
            w("live.spoken.thenLeave", "ferry" to v(VehicleForm.THE_TIME, s(b.scheduled)), "leave" to s(b.leaveBy)),
        )
    }

    fun then(b: Boat) =
        LiveLine(
            w("gate.then", "ferry" to v(VehicleForm.TIME, d(b.scheduled))),
            w("live.spoken.then", "ferry" to v(VehicleForm.THE_TIME, s(b.scheduled))),
        )

    fun thenArrives(
        b: Boat,
        a: Instant,
    ) = LiveLine(
        w("gate.thenArrives", "ferry" to v(VehicleForm.TIME, d(b.scheduled)), "time" to d(a)),
        w("live.spoken.thenArrives", "ferry" to v(VehicleForm.THE_TIME, s(b.scheduled)), "time" to s(a)),
    )

    fun ifYouMiss(
        b: Boat,
        a: Instant,
    ) = LiveLine(
        w("live.ifYouMiss", "ferry" to v(VehicleForm.TIME, d(b.scheduled)), "time" to d(a)),
        w("live.spoken.ifYouMiss", "ferry" to v(VehicleForm.THE_TIME, s(b.scheduled)), "time" to s(a)),
    )

    fun nextArrives(
        b: Boat,
        a: Instant,
    ) = LiveLine(
        w("live.nextArrives", "ferry" to v(VehicleForm.TIME, d(b.scheduled)), "time" to d(a)),
        w("live.spoken.nextArrives", "ferry" to v(VehicleForm.THE_TIME, s(b.scheduled)), "time" to s(a)),
    )

    /** `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM`: the next day's first boat. */
    fun nextDayLine(b: Boat): LiveLine? {
        val x = nextDay(b) ?: return null
        val depDay = localDate(x.scheduled, tz)
        val leaveDay = localDate(x.leaveBy, tz)
        return saidLine(
            w(
                "answer.nextDetail",
                "ferry" to dayFerry(x.scheduled),
                "leave" to dayTime(s(x.leaveBy), leaveDay.takeIf { it != depDay }, today, lang),
            ),
        )
    }

    fun lastBoat() = LiveLine(w("answer.lastBoat"))

    /** A line about one boat, `{ferry}` shown without and heard with day periods. */
    fun about(
        key: String,
        b: Boat,
    ) = LiveLine(
        w(key, "ferry" to v(VehicleForm.THE_TIME, d(b.scheduled))),
        w(key, "ferry" to v(VehicleForm.THE_TIME, s(b.scheduled))),
    )

    /** The same line, ending with the boat's gate. */
    fun aboutHere(
        key: String,
        b: Boat,
    ) = gated(b, about(key, b))

    fun onTrack(b: Boat) = aboutHere("live.onTrackFor", b)

    fun mightMake(b: Boat) = aboutHere("live.mightMake", b)

    fun cannot(
        b: Boat,
        mode: String,
    ) = about("note.cannot.${way(mode)}", b)

    fun atTerminal(b: Boat) =
        gated(b, LiveLine(w("live.atTerminal"), w("live.spoken.atTerminal", "ferry" to v(VehicleForm.THE_TIME, s(b.scheduled)))))

    /** The boat's own line at the terminal, ending with its gate. */
    fun ferryHere(b: Boat) = gated(b, plainFerry(b))

    fun pastLeave(b: Boat) = about("note.pastLeave", b)

    fun oldBoat(
        b: Boat,
        plain: LiveLine,
    ) = LiveLine(
        w("live.departsInFerry", "ferry" to v(VehicleForm.TIME_SUBJECT, d(b.scheduled))),
        w("live.departsInFerry", "ferry" to v(VehicleForm.THE_TIME_START, s(b.scheduled))),
        timer = b.departure,
        plain = plain,
    )

    /** The note for a boat that won't sail from here to there. */
    fun note(b: Boat): LiveLine {
        val x = d(b.scheduled)
        val y = s(b.scheduled)
        val sl = b.sailing

        fun both(
            key: String,
            vararg params: Pair<String, Any>,
        ) = LiveLine(
            w(key, "ferry" to v(VehicleForm.TIME_SUBJECT, x), *params),
            said(lang, w(key, "ferry" to v(VehicleForm.TIME_SUBJECT, y), *params)),
        )
        return when {
            sl.status == SailingStatus.Cancelled -> {
                LiveLine(
                    w("${noun.key}.cancelled", "time" to x),
                    w("${noun.key}.cancelled", "time" to y),
                )
            }

            sl.status == SailingStatus.Skipped -> {
                both("note.skips")
            }

            sl.boarding == StopAccess.None -> {
                both("live.noBoarding")
            }

            else -> {
                both("live.noDropOff", "to" to board.to.shortName)
            }
        }
    }

    fun boardingLine(b: Boat) =
        LiveLine(
            w("track.likelyBoarding"),
            w("track.spoken.likelyBoarding", "ferry" to v(VehicleForm.THE_TIME_START, s(b.scheduled))),
        )

    fun arrivalOf(b: Boat) =
        b.arrivalAt?.let {
            LiveArrival(LiveLine(w("arrival.line", "time" to d(it)), w("arrival.spoken.line", "time" to s(it))), it)
        }

    fun leaveNow(b: Boat): LiveLine {
        val spoken = w("live.spoken.leaveNow", "ferry" to v(VehicleForm.THE_TIME, s(b.scheduled)))
        return LiveLine(w("answer.leaveNow"), said(lang, afterGate(spoken, b.sailing.gate, lang)))
    }

    fun departingNow(b: Boat) =
        LiveLine(w("gate.departingNow"), w("live.spoken.departingNow", "ferry" to v(VehicleForm.THE_TIME_START, s(b.scheduled))))

    fun shortCannot(
        b: Boat,
        mode: String,
    ) = LiveLine(
        w("live.shortCannot.${way(mode)}", "time" to d(b.scheduled)),
        w("note.cannot.${way(mode)}", "ferry" to v(VehicleForm.THE_TIME, s(b.scheduled))),
    )

    fun tags(claimShown: Boolean): List<LiveLine> =
        buildList {
            if (board.schedule.synthetic) add(LiveLine(w("operator.demo")))
            if (claimShown && here?.demo?.location == true) add(LiveLine(w("footnote.demoLocation")))
            if (claimShown && here?.demo?.table == true) add(LiveLine(w("footnote.demoTravelTimes")))
            if (settings.deviceZone != tz) add(LiveLine(w("answer.zoneNote", "zone" to zoneName(tz, now, lang, settings.zoneNamer))))
        }

    // ── Shared pieces ──

    /** The arrival, when its date is today (a time with no day label never describes another day's boat). */
    fun arrivalToday(b: Boat) = arrivalOf(b)?.takeIf { localDate(it.at, tz) == today }

    fun boarding(b: Boat): LiveLine? {
        val from = b.boardingFrom ?: return null
        return if (from <= now && now < b.departure && !b.later) boardingLine(b) else null
    }

    fun countdownBar(b: Boat): LiveProgress {
        val end = b.boardingFrom ?: b.departure
        val w = trackWindowMinutes(t + m).toLong() * MINUTE_MS
        val start = end.minusMillis(w)
        val marks = mutableListOf<LiveMark>()
        if (start < b.leaveBy && b.leaveBy < end) marks += LiveMark(LiveMarkKind.LeaveBy, b.leaveBy)
        if (woodstock) {
            val nx = next(b)
            if (nx != null) {
                val delta = Duration.between(end, nx.boardingFrom ?: nx.departure).toMillis()
                val at = maxOf(start, now.minusMillis(delta))
                if (delta < w && start < at && at < end) marks += LiveMark(LiveMarkKind.Next, at)
            }
        }
        return LiveProgress(start, end, marks.sortedBy { it.at })
    }

    fun tripBar(
        b: Boat,
        startedAt: Instant,
    ): LiveProgress {
        val marks = mutableListOf<LiveMark>()
        if (startedAt < b.beThereBy && b.beThereBy < b.departure) marks += LiveMark(LiveMarkKind.BeThereBy, b.beThereBy)
        return LiveProgress(startedAt, b.departure, marks)
    }

    /**
     * On my way: WhenBoat, no trip, a usable boat departing today within the horizon and still ahead.
     * Flow: docs/flows/live-countdown.md#start-a-trip
     */
    fun offer(b: Boat): Boolean =
        !woodstock &&
            follow.trip == null &&
            b.usable &&
            localDate(b.departure, tz) == today &&
            now < b.departure &&
            !b.departure.isAfter(now.plusMinutes(LiveTuning.HERE_HORIZON_MINUTES))

    /** The latest rolled-from boat still before its endAt, and why it was left. */
    fun rolledFrom(): Pair<Boat, RollReason>? {
        for (r in follow.rolls.asReversed()) {
            val from = byId(r.from) ?: continue
            if (now < from.endAt) return from to r.reason
        }
        return null
    }

    /** The default staleAt: endAt, or while a fresh later estimate holds it past P, that estimate's expiry. */
    fun endStale(b: Boat): Instant = if (b.later && b.endAt > b.departure) minOf(b.endAt, b.laterExpiry!!) else b.endAt

    /** The spoken sentence (Pinned 7): headline, lines[0], the arrival after the first part naming the boat, lines[1], boarding, tags. */
    @Suppress("LongParameterList") // The sentence's parts, in the order it says them.
    fun sentence(
        headline: LiveLine?,
        headlineNamesBoat: Boolean,
        lines: List<LiveLine?>,
        arrival: LiveLine?,
        boarding: LiveLine?,
        tags: List<LiveLine>,
        skipFirst: Boolean = false,
        arrivalInSecond: Boolean = false,
    ): String {
        fun spoken(l: LiveLine) = (l.plain ?: l).spoken
        val a = if (arrivalInSecond) null else arrival
        val named = headline != null && headlineNamesBoat
        val parts = mutableListOf<String>()
        headline?.let { parts += it.spoken }
        if (a != null && named) parts += a.spoken
        lines[0]?.takeIf { !skipFirst }?.let { parts += spoken(it) }
        if (a != null && !named) parts += a.spoken
        lines[1]?.let { parts += spoken(it) }
        boarding?.let { parts += it.spoken }
        tags.forEach { parts += it.spoken }
        return parts.joinToString(". ") + "."
    }

    @Suppress("LongParameterList") // Every field a surface draws.
    fun face(
        layer: LiveLayer,
        phase: LivePhase,
        claim: LiveClaim,
        b: Boat,
        ferry: LiveLine,
        big: LiveBig,
        arrival: LiveArrival?,
        lines: List<LiveLine?>,
        boarding: LiveLine?,
        compact: LiveCompact?,
        short: LiveLine?,
        tags: List<LiveLine>,
        onMyWay: Boolean,
        spoken: String,
        progress: LiveProgress?,
        staleAt: Instant?,
        dismissAt: Instant? = null,
    ) = LiveFace(
        layer = layer,
        phase = phase,
        claim = claim,
        sailingId = b.id,
        ferry = ferry,
        route = route(),
        big = big,
        arrival = arrival,
        lines = lines,
        boarding = boarding,
        compact = compact,
        short = short,
        tags = tags,
        onMyWay = onMyWay,
        spoken = spoken,
        leaveBy = b.leaveBy,
        lastCall = b.lastCall,
        boardingFrom = b.boardingFrom,
        beThereBy = b.beThereBy,
        departure = b.departure,
        endAt = b.endAt,
        arrivalAt = b.arrivalAt,
        progress = progress,
        staleAt = staleAt,
        nextChangeAt = null,
        dismissAt = dismissAt,
    )

    fun dockTimer(b: Boat) = LiveCompact(LiveGlyph.Dock, if (now < b.departure) LiveTimer(now, b.departure) else null, null)

    /** A fallback: no arrival, claim, note, boarding or day word, and no staleAt of its own (Pinned 8). */
    @Suppress("LongParameterList") // The fields a fallback chooses; the rest are fixed.
    fun fallback(
        layer: LiveLayer,
        phase: LivePhase,
        b: Boat,
        big: LiveBig,
        lines: List<LiveLine?>,
        progress: LiveProgress?,
        onMyWay: Boolean,
        compact: LiveCompact? = dockTimer(b),
    ): LiveFace {
        val tags = tags(false)
        return face(
            layer = layer,
            phase = phase,
            claim = LiveClaim.None,
            b = b,
            ferry = plainFerry(b),
            big = big,
            arrival = null,
            lines = lines,
            boarding = null,
            compact = compact,
            short = null,
            tags = tags,
            onMyWay = onMyWay,
            spoken = sentence(big.headline, false, lines, null, null, tags),
            progress = progress,
            staleAt = null,
        )
    }

    // ── The countdown (layer 1) ──

    /** Flow: docs/flows/live-countdown.md#count-down-to-the-leave-time */
    @Suppress("CyclomaticComplexMethod", "LongMethod", "ReturnCount") // The countdown's table, phase by phase.
    fun countdown(b: Boat): Shown {
        val nx = next(b)
        if (!b.usable) return cancelledLast(b)
        if (now >= b.endAt) return ended(b, null)
        val phase =
            when {
                now < b.leaveBy -> LivePhase.Leave
                now < b.lastCall -> LivePhase.LeaveNow
                now < b.departure -> LivePhase.PastLastCall
                else -> LivePhase.Departing
            }
        val counting = phase == LivePhase.Leave || phase == LivePhase.LeaveNow
        val later = laterDate(b)
        val onMyWay = offer(b)
        val bar = countdownBar(b)
        var dayWord = later
        val lines: List<LiveLine?>
        if (counting) {
            val rolled = rolledFrom()
            val second =
                when {
                    rolled?.second == RollReason.LastCall && !woodstock -> oldBoat(rolled.first, pastLeave(rolled.first))
                    rolled?.second == RollReason.Cancelled -> note(rolled.first)
                    nx != null -> thenLeave(nx, later).also { record(nx, nx.leaveBy) }
                    else -> lastBoat()
                }
            lines = listOf(caption(b, true), second)
            record(b, b.leaveBy)
        } else {
            val nd = nextDayLine(b)
            if (nd != null) dayWord = true
            lines = listOf(nd, if (woodstock) null else oldBoat(b, pastLeave(b)))
        }
        val arrival = if (counting && !b.later) arrivalToday(b) else null
        val boarding = boarding(b)
        val big =
            when (phase) {
                LivePhase.Leave -> LiveBig(lead = LiveLine(w("live.leaveIn")), target = b.leaveBy)
                LivePhase.LeaveNow -> LiveBig(headline = leaveNow(b))
                LivePhase.PastLastCall -> LiveBig(headline = LiveLine(w("answer.noMoreToday")))
                else -> LiveBig(headline = departingNow(b))
            }
        val compact =
            when (phase) {
                LivePhase.Leave -> LiveCompact(LiveGlyph.Mark, LiveTimer(now, b.leaveBy), null)
                LivePhase.LeaveNow -> LiveCompact(LiveGlyph.Mark, null, LiveLine(w("live.now"), w("answer.leaveNow")))
                LivePhase.PastLastCall -> LiveCompact(LiveGlyph.Dock, LiveTimer(now, b.departure), null)
                else -> LiveCompact(LiveGlyph.Dock, null, null)
            }
        val stale =
            listOfNotNull(
                b.leaveBy.takeIf { phase == LivePhase.Leave },
                b.lastCall.takeIf { phase == LivePhase.LeaveNow },
                midnight().takeIf { dayWord },
            )
        val staleAt = stale.minOrNull() ?: endStale(b)

        // The fallback (Pinned 12): a post that goes stale at last call has the switch as its fallback.
        val fallback: LiveFace
        if (staleAt == b.lastCall && phase != LivePhase.PastLastCall && nx != null) {
            val after = next(nx)
            val second = if (woodstock) after?.let(::then) ?: lastBoat() else oldBoat(b, pastLeave(b))
            fallback =
                fallback(
                    LiveLayer.Countdown,
                    phase,
                    nx,
                    LiveBig(lead = LiveLine(w("live.departsIn")), target = nx.departure),
                    listOf(caption(nx, false), second),
                    countdownBar(nx),
                    onMyWay,
                )
            record(nx, nx.leaveBy)
        } else {
            // In pastLastCall the boat's own timed line is left out (the big row counts to the same instant).
            val rolled = if (counting) rolledFrom() else null
            val second =
                when {
                    rolled?.second == RollReason.LastCall && !woodstock -> oldBoat(rolled.first, pastLeave(rolled.first))
                    nx != null && counting -> then(nx)
                    else -> lastBoat()
                }
            record(b, b.leaveBy)
            fallback =
                fallback(
                    LiveLayer.Countdown,
                    phase,
                    b,
                    LiveBig(lead = LiveLine(w("live.departsIn")), target = b.departure),
                    listOf(caption(b, false), second),
                    bar,
                    onMyWay,
                )
        }

        val tags = tags(false)
        val face =
            face(
                layer = LiveLayer.Countdown,
                phase = phase,
                claim = LiveClaim.None,
                b = b,
                ferry = ferry(b),
                big = big,
                arrival = arrival,
                lines = lines,
                boarding = boarding,
                compact = compact,
                short = null,
                tags = tags,
                onMyWay = onMyWay,
                spoken =
                    sentence(
                        big.headline,
                        phase == LivePhase.LeaveNow || phase == LivePhase.Departing,
                        lines,
                        arrival?.line,
                        boarding,
                        tags,
                        skipFirst = phase == LivePhase.LeaveNow,
                    ),
                progress = bar,
                staleAt = staleAt,
            )
        return Shown(LiveStatus.Show, LiveContent(face, fallback, null, true))
    }

    /**
     * A followed boat that won't sail, with no next boat today (Pinned 11).
     * Flow: docs/flows/live-countdown.md#end-it
     */
    fun cancelledLast(b: Boat): Shown {
        if (now >= b.endAt) return ended(b, null)
        val nd = nextDayLine(b)
        val note = note(b)
        val lines = listOf(nd, note)
        val tags = tags(false)
        val layer = if (follow.trip != null) LiveLayer.Trip else LiveLayer.Countdown
        val headline = LiveLine(w("answer.noMoreToday"))
        record(b, null)
        val mark = LiveCompact(LiveGlyph.Mark, null, null)
        val face =
            face(
                layer = layer,
                phase = LivePhase.PastLastCall,
                claim = LiveClaim.None,
                b = b,
                ferry = ferry(b),
                big = LiveBig(headline = headline),
                arrival = null,
                lines = lines,
                boarding = null,
                compact = mark,
                short = null,
                tags = tags,
                onMyWay = false,
                spoken = sentence(headline, false, lines, null, null, tags),
                progress = null,
                staleAt = if (nd != null) midnight() else endStale(b),
            )
        val fb = fallback(layer, LivePhase.PastLastCall, b, LiveBig(headline = note), listOf(lastBoat(), null), null, false, mark)
        return Shown(LiveStatus.Show, LiveContent(face, fb, null, true))
    }

    /**
     * Final content once the followed boat can't roll and has reached its endAt.
     * Flow: docs/flows/live-countdown.md#end-it
     */
    fun ended(
        b: Boat,
        arrival: LiveArrival?,
    ): Shown {
        val nx = if (b.usable) next(b) else null
        val last = follow.trip?.stopped == TripStopped.LastBoat || nx == null
        val nd = if (last) nextDayLine(b) else null
        val headline = if (last) LiveLine(w("answer.noMoreToday")) else ferry(b)
        val lines: List<LiveLine?> =
            if (nx == null || last) {
                listOf(nd, null)
            } else {
                listOf(nx.arrivalAt?.let { thenArrives(nx, it) } ?: then(nx), null)
            }
        val shownArrival = if (last) null else arrival
        var dismissAt = if (b.usable) b.arrivalAt ?: b.endAt else b.endAt
        if (nd != null) dismissAt = minOf(dismissAt, midnight())
        val tags = tags(false)
        val face =
            face(
                layer = if (follow.trip != null) LiveLayer.Trip else LiveLayer.Countdown,
                phase = LivePhase.Ended,
                claim = LiveClaim.None,
                b = b,
                ferry = ferry(b),
                big = LiveBig(headline = headline),
                arrival = shownArrival,
                lines = lines,
                boarding = null,
                compact = null,
                short = null,
                tags = tags,
                onMyWay = false,
                spoken = sentence(headline, !last, lines, shownArrival?.line, null, tags),
                progress = null,
                staleAt = dismissAt,
                dismissAt = dismissAt,
            )
        return Shown(LiveStatus.End, LiveContent(face, null, null, true))
    }

    // ── The trip (layer 2) ──

    fun maxAge(): Duration = TravelTuning.maxAge(here?.mode ?: TravelMode.Walk)

    /** A usable band: status band, fresh enough for the mode, and not the other end. */
    @Suppress("ReturnCount") // One return per reason a band can't be used.
    fun usableBand(): LiveBand? {
        val h = here ?: return null
        val trip = follow.trip ?: return null
        val band = h.band
        if (!trip.located || h.status != HereStatus.Band || band == null) return null

        fun usable(b: LiveBand?) = b != null && !now.isAfter(b.observedAt.plus(maxAge()))
        if (!usable(band)) return null
        val other = h.other
        if (usable(other) && other!!.hiMinutes < band.reachMinutes) return null
        return band
    }

    fun bandExpiry(band: LiveBand): Instant = band.observedAt.plus(maxAge()).plusMillis(1)

    /** Flow: docs/flows/live-countdown.md#judge-the-trip-from-a-fix */
    fun cannotRaw(
        b: Boat,
        band: LiveBand,
    ): Boolean {
        val slack = if (next(b) != null) 0L else LiveTuning.LAST_BOAT_SLACK_MINUTES
        return band.observedAt.plusMinutes(band.reachMinutes.toLong()) > b.endAt.plusMinutes(slack)
    }

    /**
     * At the gate: walk at a firm lo 0 only. Never a drive (parking and the walk are ahead), and
     * never a bike: its reach 0 is anything within about 500 m and may come from a cell across the water.
     */
    private fun atGate(band: LiveBand): Boolean = here?.mode == TravelMode.Walk && band.precise && band.agrees && band.loMinutes == 0

    /**
     * The claim for [b] from [band] (the order arrived, cannot, onTrack, close, none), and the memory after it.
     * Flow: docs/flows/live-countdown.md#judge-the-trip-from-a-fix
     */
    @Suppress("ReturnCount") // One return per claim, in the pinned order.
    fun classify(
        b: Boat,
        band: LiveBand,
        memory: LiveMemory,
    ): Pair<LiveClaim, LiveMemory> {
        val raw = cannotRaw(b, band)
        if (atGate(band)) {
            return LiveClaim.Arrived to LiveMemory()
        }
        var after = LiveMemory()
        if (band.precise && raw) {
            val seen = memory.cannotSeen
            if (band.agrees &&
                seen?.sailingId == b.id &&
                !seen.observedAt.isAfter(band.observedAt.minusSeconds(LiveTuning.CANNOT_SPACING_SECONDS))
            ) {
                return LiveClaim.Cannot to LiveMemory()
            }
            after = LiveMemory(if (seen?.sailingId == b.id) seen else LiveCannotSeen(b.id, band.observedAt))
        }
        if (!band.confident) return LiveClaim.None to after
        val hi = pacedMinutes(band.estimate, settings.pace)
        if (!band.observedAt.plusMinutes(hi.toLong()).isAfter(b.beThereBy)) return LiveClaim.OnTrack to after
        return LiveClaim.Close to after
    }

    fun missLine(b: Boat): LiveLine {
        val nx = next(b) ?: return lastBoat()
        return nx.arrivalAt?.let { ifYouMiss(nx, it) } ?: then(nx)
    }

    /** Flow: docs/flows/live-countdown.md#word-the-trip */
    @Suppress("CyclomaticComplexMethod", "LongMethod", "LongParameterList") // The trip's table, claim by claim.
    fun tripContent(
        b: Boat,
        claimIn: LiveClaim,
        cannotFrom: Boat?,
        under: LiveClaim,
        band: LiveBand?,
        pending: Boolean,
        alertText: LiveAlertText?,
    ): Shown {
        val trip = follow.trip!!
        if (now >= b.endAt) {
            val reach = trip.startedAt < b.lastCall && trip.stopped != TripStopped.LastBoat
            return ended(b, if (reach) arrivalToday(b) else null)
        }
        val mode = (here?.mode ?: settings.mode).wire
        val phase =
            when {
                now >= b.departure -> LivePhase.Departing
                trip.stopped == TripStopped.Arrived -> LivePhase.AtTerminal
                else -> LivePhase.OnTheWay
            }
        val claim = if (phase == LivePhase.Departing) LiveClaim.None else claimIn
        val ownReach = trip.startedAt < b.lastCall
        var short: LiveLine? = null
        var dayWord = false
        var arrivalClaim = claim
        var arrivalInSecond = false
        val lastBoatCannot = claim == LiveClaim.Cannot && cannotFrom == null
        val lines: List<LiveLine?>
        when {
            claim == LiveClaim.Cannot && cannotFrom != null -> {
                val a = b.arrivalAt
                val second =
                    when {
                        under == LiveClaim.Close -> mightMake(b)
                        a != null -> nextArrives(b, a)
                        else -> then(b)
                    }
                arrivalInSecond = under != LiveClaim.Close && a != null
                lines = listOf(cannot(cannotFrom, mode), second)
                short = shortCannot(cannotFrom, mode)
                arrivalClaim = under
            }

            lastBoatCannot -> {
                val nd = nextDayLine(b)
                if (nd != null) dayWord = true
                lines = listOf(cannot(b, mode), nd)
                short = shortCannot(b, mode)
            }

            claim == LiveClaim.OnTrack -> {
                lines = listOf(onTrack(b), beThereShort(b))
                short = LiveLine(w("live.onTrack"))
            }

            claim == LiveClaim.Close -> {
                lines = listOf(mightMake(b), missLine(b))
                short = LiveLine(w("live.mightMakeIt"))
            }

            claim == LiveClaim.Arrived -> {
                lines = listOf(atTerminal(b), missLine(b))
            }

            phase == LivePhase.AtTerminal -> {
                lines = listOf(ferryHere(b), missLine(b))
            }

            trip.stopped == TripStopped.LastBoat -> {
                val nd = nextDayLine(b)
                if (nd != null) dayWord = true
                lines = listOf(beThere(b), nd)
            }

            ownReach -> {
                val rolled = rolledFrom()
                val second =
                    when (rolled?.second) {
                        RollReason.Cannot -> oldBoat(rolled.first, beThereNoGate(rolled.first))
                        RollReason.Cancelled -> note(rolled.first)
                        else -> missLine(b)
                    }
                lines = listOf(beThere(b), second)
            }

            else -> {
                lines = listOf(missLine(b), beThere(b))
            }
        }

        // Whose arrival shows: the followed boat's, when it's reachable by the best evidence.
        val reachable =
            !b.later &&
                trip.stopped != TripStopped.LastBoat &&
                !lastBoatCannot &&
                (
                    arrivalClaim == LiveClaim.OnTrack ||
                        arrivalClaim == LiveClaim.Arrived ||
                        ((arrivalClaim == LiveClaim.None || arrivalClaim == LiveClaim.Close) && !pending && ownReach)
                )
        val arrival = if (reachable) arrivalToday(b) else null

        val youHave = phase == LivePhase.OnTheWay && trip.stopped != TripStopped.LastBoat && !lastBoatCannot && now < b.beThereBy
        val big =
            when {
                phase == LivePhase.Departing -> LiveBig(headline = departingNow(b))
                youHave -> LiveBig(lead = LiveLine(w("live.youHave")), target = b.beThereBy)
                else -> LiveBig(lead = LiveLine(w("live.departsIn")), target = b.departure)
            }
        val compact =
            when {
                phase == LivePhase.Departing -> LiveCompact(LiveGlyph.Dock, null, null)
                youHave -> LiveCompact(LiveGlyph.Buoy, LiveTimer(now, b.beThereBy), null)
                else -> LiveCompact(LiveGlyph.Dock, LiveTimer(now, b.departure), null)
            }
        val stale =
            listOfNotNull(
                b.beThereBy.takeIf { youHave },
                band?.takeIf { claim != LiveClaim.None }?.let(::bandExpiry),
                midnight().takeIf { dayWord },
            )
        val staleAt = stale.minOrNull() ?: endStale(b)
        val bar = tripBar(b, trip.startedAt)

        val rolled = rolledFrom()
        val fbBig =
            if (youHave && staleAt < b.beThereBy) {
                LiveBig(lead = LiveLine(w("live.youHave")), target = b.beThereBy)
            } else {
                LiveBig(lead = LiveLine(w("live.departsIn")), target = b.departure)
            }
        val nx = next(b)
        val fbSecond =
            when {
                rolled?.second == RollReason.Cannot -> oldBoat(rolled.first, beThereNoGate(rolled.first))
                nx != null -> then(nx)
                else -> lastBoat()
            }
        val fallback =
            fallback(
                LiveLayer.Trip,
                phase,
                b,
                fbBig,
                listOf(if (phase == LivePhase.AtTerminal) ferryHere(b) else beThere(b), fbSecond),
                bar,
                false,
                if (phase ==
                    LivePhase.Departing
                ) {
                    LiveCompact(LiveGlyph.Dock, null, null)
                } else {
                    LiveCompact(LiveGlyph.Dock, LiveTimer(now, b.departure), null)
                },
            )

        val boarding = boarding(b)
        val tags = tags(claim != LiveClaim.None)
        val stopLocation =
            !trip.located || trip.stopped != null || now >= b.departure || now >= trip.startedAt.plusMinutes(LiveTuning.TRIP_CAP_MINUTES)
        val face =
            face(
                layer = LiveLayer.Trip,
                phase = phase,
                claim = claim,
                b = b,
                ferry = ferry(b),
                big = big,
                arrival = arrival,
                lines = lines,
                boarding = boarding,
                compact = compact,
                short = short,
                tags = tags,
                onMyWay = false,
                spoken = sentence(big.headline, true, lines, arrival?.line, boarding, tags, arrivalInSecond = arrivalInSecond),
                progress = bar,
                staleAt = staleAt,
            )
        return Shown(LiveStatus.Show, LiveContent(face, fallback, alertText, stopLocation))
    }

    /**
     * `That sailing is no longer in the timetable`, from the saved departure (Pinned 20).
     * Flow: docs/flows/live-countdown.md#end-it
     */
    fun gone(
        id: String,
        scheduled: Instant,
    ): Shown {
        val planMinutes = (t + m).toLong()
        val leaveBy = earliest(scheduled.minusMinutes(planMinutes), follow.boats[id]?.floor)!!
        val departure = leaveBy.plusMinutes(planMinutes)
        val lead = boardingLeadMinutes("")
        val dismissAt = now.plusMinutes(LiveTuning.GONE_DISMISS_MINUTES)
        val ferry = LiveLine(v(VehicleForm.TIME_START, d(scheduled)), v(VehicleForm.THE_TIME_START, s(scheduled)))
        val lines = listOf(LiveLine(w("live.sailingGone")), null)
        val tags = tags(false)
        val face =
            LiveFace(
                layer = if (follow.trip != null) LiveLayer.Trip else LiveLayer.Countdown,
                phase = LivePhase.Ended,
                claim = LiveClaim.None,
                sailingId = id,
                ferry = ferry,
                route = route(),
                big = LiveBig(headline = ferry),
                arrival = null,
                lines = lines,
                boarding = null,
                compact = null,
                short = null,
                tags = tags,
                onMyWay = false,
                spoken = sentence(ferry, true, lines, null, null, tags),
                leaveBy = leaveBy,
                lastCall = maxOf(leaveBy, departure.minusMinutes(t + LiveTuning.LAST_CALL_MINUTES)),
                boardingFrom = lead?.let { departure.minusMinutes(it.toLong()) },
                beThereBy = departure.minusMinutes(m.toLong()),
                departure = departure,
                endAt = scheduled,
                arrivalAt = null,
                progress = null,
                staleAt = dismissAt,
                nextChangeAt = null,
                dismissAt = dismissAt,
            )
        return Shown(LiveStatus.End, LiveContent(face, null, null, true))
    }
}

private class Built(
    val result: LiveResult,
    val instants: Set<Instant>,
)

private fun rekey(
    f: State,
    from: String,
    to: String,
) {
    fun swap(id: String) = if (id == from) to else id
    f.picked = swap(f.picked)
    f.sailingId = swap(f.sailingId)
    f.boats = f.boats.mapKeys { swap(it.key) }.toMutableMap()
    f.rolls = f.rolls.map { it.copy(from = swap(it.from), to = swap(it.to)) }.toMutableList()
}

@Suppress("CyclomaticComplexMethod", "LongMethod", "LongParameterList", "ReturnCount", "NestedBlockDepth") // liveContent's steps, in order.
private fun build(
    board: DepartureBoard?,
    follow0: LiveFollow,
    now: Instant,
    settings: LiveSettings,
    alert: LiveAlert?,
    here: LiveHere?,
    memory0: LiveMemory,
): Built {
    val follow = State.of(follow0)

    fun none(status: LiveStatus) = Built(LiveResult(status, null, follow.freeze(), memory0), emptySet())
    if (board == null) return none(LiveStatus.Keep)

    // Flow: docs/flows/live-countdown.md#find-the-followed-boat
    // Find the followed sailing: by id, else the same boat under a new trip id on a date the board verifies.
    var sailing = board.sailings.firstOrNull { it.id == follow.sailingId }
    if (sailing == null) {
        val id = follow.sailingId
        val saved = follow.boats[id]
        val date = serviceDateOf(id)
        val status = board.dates.firstOrNull { it.date == date }?.status
        val verified = status == DateStatus.Service || status == DateStatus.NoService
        if (saved != null && verified) {
            val same = board.sailings.filter { it.serviceDate == date && parseInstant(it.scheduledDeparture) == saved.scheduledDeparture }
            if (same.size == 1) {
                sailing = same[0]
                rekey(follow, id, same[0].id)
            }
        }
        if (sailing == null) {
            if (saved != null && now >= saved.scheduledDeparture) return none(LiveStatus.End)
            if (!verified || saved == null) return none(LiveStatus.Keep)
            val live = Live(board, follow, now, settings, alert, here)
            val shown = live.gone(id, saved.scheduledDeparture)
            return Built(LiveResult(shown.status, shown.content, follow.freeze(), memory0), live.instants)
        }
    }

    val live = Live(board, follow, now, settings, alert, here)
    var trip = follow.trip
    var memory = memory0

    // Flow: docs/flows/live-countdown.md#go-back-to-the-first-boat
    // On my way undoes the lastCall rolls that assumed the rider hadn't left (Pinned 15).
    if (trip != null) {
        val startedAt = trip.startedAt
        val i =
            follow.rolls.indexOfFirst { r ->
                r.reason == RollReason.LastCall && live.byId(r.from)?.let { it.departure > startedAt } == true
            }
        if (i >= 0) {
            follow.sailingId = follow.rolls[i].from
            follow.rolls = follow.rolls.subList(0, i).toMutableList()
        }
        // The cap: location stops 90 minutes after On my way (inclusive).
        val cap = trip.startedAt.plusMinutes(LiveTuning.TRIP_CAP_MINUTES)
        if (trip.located && trip.stopped == null && now >= cap) {
            trip = trip.copy(stopped = TripStopped.Cap)
            follow.trip = trip
        }
        if (trip.located) live.instants += cap
    }
    var cur = live.byId(follow.sailingId) ?: live.boat(sailing)

    val band = if (trip != null) live.usableBand() else null
    band?.let { live.instants += live.bandExpiry(it) }
    here?.other?.let { live.instants += live.bandExpiry(it) }

    // Flow: docs/flows/live-countdown.md#go-back-to-the-first-boat
    // Back again: a newer usable, confident band for which the rolled-from boat is reachable undoes a cannot roll.
    val backAgain = band?.takeIf { it.confident && trip?.stopped == null }
    if (trip != null && backAgain != null) {
        val last = follow.rolls.lastOrNull()
        if (last?.reason == RollReason.Cannot) {
            val from = live.byId(last.from)
            if (from != null && now < from.departure && !live.cannotRaw(from, backAgain)) {
                follow.rolls.removeAt(follow.rolls.lastIndex)
                follow.sailingId = from.id
                cur = from
            }
        }
    }

    // Flow: docs/flows/live-countdown.md#roll-to-the-next-boat
    // Rolls: a cancellation at once; with no trip, the next-boat switch at last call (exclusive), repeated.
    fun roll(
        from: String,
        to: String,
        reason: RollReason,
    ) {
        follow.rolls.add(LiveRoll(from, to, reason))
        follow.sailingId = to
    }
    do {
        val nx = live.next(cur)
        val reason =
            when {
                nx == null -> null
                !cur.usable -> RollReason.Cancelled
                trip == null && now >= cur.lastCall -> RollReason.LastCall
                else -> null
            }
        if (nx != null && reason != null) {
            roll(cur.id, nx.id, reason)
            cur = nx
        }
    } while (reason != null)
    for (r in follow.rolls) {
        live.byId(r.from)?.let { live.record(it, null) }
        live.byId(r.to)?.let { live.record(it, null) }
    }

    val shown: Shown
    if (trip == null) {
        shown = live.countdown(cur)
    } else if (!cur.usable) {
        shown = live.cancelledLast(cur)
    } else {
        var claim = LiveClaim.None
        var under = LiveClaim.None
        var cannotFrom: Boat? = null
        var out: LiveAlertText? = null
        val mode = (here?.mode ?: settings.mode).wire
        val claimBand = band?.takeIf { now < cur.departure }
        if (claimBand != null && trip.stopped == null && trip.located) {
            val c = live.classify(cur, claimBand, memory)
            memory = c.second
            claim = c.first
            if (claim == LiveClaim.Cannot) {
                val nx = live.next(cur)
                val alertNow = !follow.alerted
                if (nx != null) {
                    roll(cur.id, nx.id, RollReason.Cannot)
                    live.record(nx, null)
                    cannotFrom = cur
                    cur = nx
                    val c2 = live.classify(cur, claimBand, LiveMemory())
                    memory = c2.second
                    under = c2.first
                    if (alertNow) {
                        val a = cur.arrivalAt
                        out =
                            LiveAlertText(
                                live.w("live.shortCannot.${live.way(mode)}", "time" to live.s(cannotFrom.scheduled)),
                                live.v(VehicleForm.TIME, live.s(cur.scheduled)).let { ferry ->
                                    if (a != null) {
                                        live.w("live.nextArrives", "ferry" to ferry, "time" to live.s(a))
                                    } else {
                                        live.w("live.next", "ferry" to ferry)
                                    }
                                },
                            )
                    }
                } else {
                    trip = trip.copy(stopped = TripStopped.LastBoat)
                    follow.trip = trip
                    if (alertNow) {
                        out =
                            LiveAlertText(
                                live.w("live.shortCannot.${live.way(mode)}", "time" to live.s(cur.scheduled)),
                                (live.nextDayLine(cur) ?: live.lastBoat()).text,
                            )
                    }
                }
                if (alertNow) follow.alerted = true
            } else if (claim == LiveClaim.Arrived) {
                trip = trip.copy(stopped = TripStopped.Arrived)
                follow.trip = trip
            } else {
                // A cannot roll made earlier keeps its sentence while the band still says can't for its from-boat.
                val last = follow.rolls.lastOrNull()
                val from = if (last?.reason == RollReason.Cannot) live.byId(last.from) else null
                if (from != null && live.cannotRaw(from, claimBand)) {
                    under = claim
                    claim = LiveClaim.Cannot
                    cannotFrom = from
                }
            }
        } else if (claimBand != null && trip.located) {
            // Location has stopped: a claim that stopped it shows while its band is usable.
            if (trip.stopped == TripStopped.Arrived && live.classify(cur, claimBand, memory).first == LiveClaim.Arrived) {
                claim = LiveClaim.Arrived
            }
            if (trip.stopped == TripStopped.LastBoat && live.cannotRaw(cur, claimBand)) claim = LiveClaim.Cannot
        }
        val pending = memory.cannotSeen?.sailingId == cur.id
        shown = live.tripContent(cur, claim, cannotFrom, under, claimBand, pending, out)
    }

    // follow.boats: the followed boat, both boats of every roll, and every boat whose leave-by the post shows (Pinned 14).
    live.record(cur, null)
    for ((id, floor) in live.shown) {
        val b = live.byId(id) ?: continue
        follow.boats[id] = LiveBoat(b.scheduled, earliest(follow.boats[id]?.floor, floor))
    }

    // A late relaunch after final content's dismissAt ends at once.
    val dismissAt = shown.content.face.dismissAt
    if (shown.status == LiveStatus.End && dismissAt != null && now > dismissAt) {
        return Built(LiveResult(LiveStatus.End, null, follow.freeze(), memory), live.instants)
    }
    return Built(LiveResult(shown.status, shown.content, follow.freeze(), memory), live.instants)
}

/**
 * Content with what changes on every post removed: the compact timer's start,
 * Woodstock's next-shuttle mark, nextChangeAt, and the one-time alert (sent
 * with the update that adds the trip's first cannot roll, never again).
 */
private fun comparable(r: LiveResult): Any? {
    fun strip(f: LiveFace?) =
        f?.copy(
            compact = f.compact?.let { c -> c.copy(timer = c.timer?.copy(start = Instant.EPOCH)) },
            progress = f.progress?.let { p -> p.copy(marks = p.marks.filter { it.kind != LiveMarkKind.Next }) },
            nextChangeAt = null,
        )
    val c = r.content
    return r.status to c?.let { LiveContent(strip(it.face)!!, strip(it.fallback), null, it.stopLocation) }
}

/** Fresh estimates on the board stop being fresh at `observedAt + 601 s`. */
private fun estimateExpiries(
    board: DepartureBoard,
    now: Instant,
): List<Instant> = board.sailings.mapNotNull { estimateExpiry(it, now) }.filter { it > now }

/**
 * The Live Activity's content for the followed sailing at [now]. Pure and
 * idempotent: passing back the `follow` and `memory` it returned gives the
 * same content, with no second roll and no second alert.
 */
@Suppress("LongParameterList")
fun liveContent(
    board: DepartureBoard?,
    follow: LiveFollow,
    now: Instant,
    settings: LiveSettings,
    alert: LiveAlert? = null,
    here: LiveHere? = null,
    memory: LiveMemory = LiveMemory(),
): LiveResult {
    val built = build(board, follow, now, settings, alert, here, memory)
    val r = built.result
    val c = r.content
    if (c == null || r.status != LiveStatus.Show || board == null) return r
    // nextChangeAt: the earliest instant after now at which any field would differ.
    val base = comparable(r)
    var change: Instant? =
        built.instants
            .filter { it > now }
            .sorted()
            .firstOrNull { t -> comparable(build(board, r.follow, t, settings, alert, here, r.memory).result) != base }
    for (t in estimateExpiries(board, now)) change = earliest(change, t)
    return r.copy(content = c.copy(face = c.face.copy(nextChangeAt = change)))
}
