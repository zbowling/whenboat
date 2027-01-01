// What a rider reads about parking at a terminal (docs/domain/parking.md
// "What a rider reads"). Pure; pinned by service/fixtures/parking/cases.json
// `text`. Parking never changes an answer, a row or a leave alert.
package dev.whenboat.core.engine

import dev.whenboat.core.model.PaidHours
import dev.whenboat.core.model.ParkingDoc
import dev.whenboat.core.model.ParkingLot
import dev.whenboat.core.model.ParkingPay
import dev.whenboat.core.model.ParkingReading
import dev.whenboat.core.model.ParkingRule
import dev.whenboat.core.model.ParkingSource
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit

/** The details' lines, by heading; one with none has no heading. */
data class ParkingFacts(
    val price: List<String>,
    /** Empty where the ways to pay aren't known or there is nothing to pay. */
    val pay: List<String>,
    val spaces: List<String>,
    val full: List<String>,
    /** How a garage validates the ticket; empty for a lot. */
    val validate: List<String>,
    val source: List<String>,
    val sourceUrl: String,
)

data class ParkingText(
    /** The line is a live count; else how full the lot usually is ([fill]), or its price and size. */
    val live: Boolean,
    val title: String,
    val detail: String?,
    val spoken: String,
    /** Null where how full the lot is isn't known: never an empty bar, which would look like room. */
    val fill: ParkingFill?,
    /** The usual day, hour by hour; empty where it isn't known. */
    val hours: List<ParkingHour>,
    val facts: ParkingFacts,
    /** An invented reading or level is shown: mark it Demo. */
    val demo: Boolean,
    /** When the words next change by themselves; null when they don't. */
    val nextChange: Instant?,
)

/** The headings of the details, in order. */
data class ParkingLabels(
    val price: String,
    val pay: String,
    val spaces: String,
    val full: String,
    val validate: String,
    val source: String,
)

fun parkingLabels(lang: String = ENGLISH) =
    ParkingLabels(
        price = tr(lang, "parking.labelPrice"),
        pay = tr(lang, "parking.labelPay"),
        spaces = tr(lang, "parking.labelSpaces"),
        full = tr(lang, "parking.labelFull"),
        validate = tr(lang, "parking.labelValidate"),
        source = tr(lang, "parking.labelSource"),
    )

/**
 * When a rider who drives reaches the lot for a boat: before its scheduled
 * departure by the margin and the walk from the lot (null: not known), and
 * never before [now] (null: nothing holds it back, as in the question after a trip).
 * Flow: docs/flows/parking.md#show-it-only-to-a-rider-who-drives
 */
fun reachesLotAt(
    scheduledDeparture: Instant,
    marginMinutes: Int,
    parkAndWalkMinutes: Int?,
    now: Instant?,
): Instant {
    val at = scheduledDeparture - Duration.ofMinutes((marginMinutes + (parkAndWalkMinutes ?: 0)).toLong())
    return if (now != null) maxOf(now, at) else at
}

/** A saved copy older than this says no price. */
private const val COPY_MAX_DAYS = 14L

/** Nor does a lot whose source was last checked longer ago than this. */
private const val CHECKED_MAX_DAYS = 90L
private const val LIVE_MAX_MINUTES = 20L

/** A live count is the line only for a lot reached this soon. */
private const val LIVE_AHEAD_MINUTES = 60L
private val CLOCK_SLACK = Duration.ofMinutes(1)
private const val CENTS = 100
private const val PERCENT = 100
private const val HOURS = 24

/** The chart names every third hour. */
private const val LABEL_EVERY = 3

/** Three days or more in a row are a range. */
private const val RANGE_DAYS = 3

/** `$3`, `$0.75`. */
private fun dollars(cents: Int): String {
    val rest = cents % CENTS
    return if (rest == 0) "$${cents / CENTS}" else "$${cents / CENTS}.${rest.toString().padStart(2, '0')}"
}

/** `Tue to Thu`, `Mon to Wed and Fri`. */
private fun dayList(
    days: List<Int>,
    lang: String,
): String {
    fun name(d: Int) = tr(lang, "weekday.$d")
    val runs = mutableListOf<MutableList<Int>>()
    for (d in days.distinct().sorted()) {
        if (runs.lastOrNull()?.last() == d - 1) runs.last().add(d) else runs.add(mutableListOf(d))
    }
    return listOfWords(
        lang,
        runs.flatMap { run ->
            if (run.size >= RANGE_DAYS) {
                listOf(tr(lang, "parking.dayRange", "first" to name(run.first()), "last" to name(run.last())))
            } else {
                run.map(::name)
            }
        },
    )
}

/** Open spaces of one kind, out of [total] where the number in use is known. */
private data class LiveCount(
    val open: Int,
    val total: Int?,
    val observed: Instant,
    val until: Instant,
) {
    /** Whole minutes since the count was true. */
    fun age(now: Instant): Long = maxOf(0L, Duration.between(observed, now).toMinutes())

    /** `Live · updated 4 min ago`. */
    fun updated(
        now: Instant,
        lang: String,
    ): String = age(now).let { if (it == 0L) tr(lang, "parking.liveNow") else tr(lang, "parking.liveMinutes", "n" to it) }

    /** When the age next changes, or the count is dropped. */
    fun nextChange(now: Instant): Instant = minOf(until, observed + Duration.ofMinutes(age(now) + 1))
}

/** Taken spaces count only when the number in use is known. */
private fun openSpaces(r: ParkingReading): Int? =
    when (r.countType) {
        "openSpaces" -> r.value
        "occupiedSpaces" -> r.effectiveCapacity?.let { maxOf(0, it - r.value) }
        else -> null
    }

/**
 * The open spaces of one kind, from the newest reading still live by the
 * device's clock.
 *
 * Flow: docs/flows/parking.md#drop-a-count-that-is-too-old
 */
private fun liveCount(
    doc: ParkingDoc,
    lot: String,
    spaceType: String,
    now: Instant,
): LiveCount? {
    if (doc.live.status != "live") return null
    return doc.live.readings
        .filter { it.lot == lot && it.spaceType == spaceType }
        .mapNotNull { r ->
            openSpaces(r)?.let { open ->
                val observed = parseInstant(r.interval.end)
                LiveCount(
                    open,
                    r.effectiveCapacity,
                    observed,
                    minOf(
                        parseInstant(r.liveUntil),
                        observed + Duration.ofMinutes(LIVE_MAX_MINUTES),
                    ),
                )
            }
        }.filter { it.observed <= now + CLOCK_SLACK && now < it.until }
        .maxByOrNull { it.observed }
}

/** A saved copy or a source too old to go by. */
private fun isOld(
    source: ParkingSource,
    now: Instant,
    fetchedAt: Instant,
    today: String,
) = Duration.between(fetchedAt, now) > Duration.ofDays(COPY_MAX_DAYS) || daysBetween(source.checked, today) > CHECKED_MAX_DAYS

/** The rule that holds on [date], or null: then the price is unknown, never free. */
private fun ruleOn(
    lot: ParkingLot,
    date: String,
    now: Instant,
    fetchedAt: Instant,
    today: String,
): ParkingRule? {
    if (isOld(lot.source, now, fetchedAt, today)) return null
    return lot.rules
        .firstOrNull { r -> r.from <= date && r.until?.let { date < it } != false }
        ?.takeUnless { date in it.unknownOn }
}

private fun instantOn(
    date: String,
    hm: String,
    zone: String,
) = hm.split(":").let { (h, m) -> zonedInstant(date, h.toInt(), m.toInt(), zone) }

/** The paid hours still ahead on [date] for a car left at [at]: before they begin counts, after they end doesn't. */
private fun paidAhead(
    rule: ParkingRule,
    date: String,
    at: Instant,
    zone: String,
): PaidHours? = rule.paid.firstOrNull { isoWeekday(date) in it.days && at < instantOn(date, it.end, zone) }

/**
 * Whether a car left at [terminal] at [at] has to be paid for that day. False
 * when the price isn't known: never a reminder on a guess.
 *
 * Flow: docs/flows/trip-check.md#add-the-parking-reminder
 */
fun parkingCosts(
    doc: ParkingDoc,
    terminal: String,
    at: Instant,
    now: Instant,
    fetchedAt: Instant,
): Boolean {
    val lot = doc.lots.firstOrNull { it.terminal == terminal } ?: return false
    val date = localDate(at, doc.timeZone)
    val rule = ruleOn(lot, date, now, fetchedAt, localDate(now, doc.timeZone))
    return rule != null && paidAhead(rule, date, at, doc.timeZone) != null
}

private data class Line(
    val title: String,
    val detail: String?,
    val spoken: String,
)

/** The words for one lot on the date the rider gets there. */
@Suppress("LongParameterList") // The lot, its rule, the two dates, and how it is shown.
private class ParkingWords(
    private val lot: ParkingLot,
    private val rule: ParkingRule?,
    private val at: Instant,
    private val today: String,
    private val zone: String,
    private val clock: ClockFormat,
    private val lang: String,
) {
    private val date = localDate(at, zone)
    private val spaces = tr(lang, "parking.spaces", "n" to lot.spaces.cars)
    private val evs = lot.spaces.ev?.let { tr(lang, "parking.ev", "n" to it) }

    private fun time(hm: String) = fullTime(instantOn(date, hm, zone), zone, clock, lang)

    private fun line(
        title: String,
        vararg details: String?,
    ): Line {
        val detail = details.filterNotNull().joinToString(" · ").ifEmpty { null }
        return Line(title, detail, said(lang, listOfNotNull(title, detail).joinToString(" · ")))
    }

    private fun onDay(
        key: String,
        vararg params: Pair<String, Any>,
    ): String =
        when (dayKind(date, today)) {
            DayKind.TODAY -> tr(lang, "parking.${key}Today", *params)
            DayKind.TOMORROW -> tr(lang, "parking.${key}Tomorrow", *params)
            else -> tr(lang, "parking.${key}On", "day" to dayLabel(date, today, lang), *params)
        }

    fun price(): Line {
        val first = rule?.paid?.firstOrNull()
        return when {
            rule == null -> line(tr(lang, "parking.noPrice", "n" to lot.spaces.cars))
            first == null -> line(onDay("free"), spaces, evs)
            else -> paidLine(rule, first)
        }
    }

    private fun paidLine(
        rule: ParkingRule,
        first: PaidHours,
    ): Line {
        val next = paidAhead(rule, date, at, zone)
        if (next != null) {
            return line(
                onDay("paid", "price" to dollars(next.dailyCents)),
                spaces,
                tr(lang, "parking.paidDaysUntil", "days" to dayList(next.days, lang), "time" to time(next.end)),
            )
        }
        val over = rule.paid.lastOrNull { isoWeekday(date) in it.days }
        val title = if (over == null) onDay("free") else tr(lang, "parking.freeAfter", "time" to time(over.end))
        return line(title, spaces, tr(lang, "parking.paidDays", "days" to dayList(first.days, lang)))
    }

    /** What the rider pays then, short; null when the price isn't known. */
    private fun cost(): String? {
        if (rule == null) return null
        val windows = rule.paid.filter { isoWeekday(date) in it.days }
        val next = windows.firstOrNull { at < instantOn(date, it.end, zone) }
        val over = windows.lastOrNull()
        return when {
            next != null -> tr(lang, "parking.costDay", "price" to dollars(next.dailyCents))
            over != null -> tr(lang, "parking.costFreeAfter", "time" to time(over.end))
            else -> tr(lang, "parking.costFree")
        }
    }

    /** `Usually full from 8:10 AM`, until the lot starts to empty. */
    private fun fullFrom(usual: UsualAt): String? = usual.fullFrom?.let { tr(lang, "parking.fullFrom", "time" to time(hourMinute(it))) }

    fun usual(usual: UsualAt): Line = line(tr(lang, usual.band.usualKey), fullFrom(usual) ?: spaces, cost())

    fun usualFacts(usual: UsualAt): List<String> {
        val levels = usual.day.levels
        return listOfNotNull(
            tr(lang, "parking.arrive", "time" to fullTime(at, zone, clock, lang)),
            fullFrom(usual),
            tr(
                lang,
                "parking.counted",
                "n" to levels.daysCounted,
                "days" to dayList(levels.days, lang),
                "first" to absoluteDate(levels.from, lang),
                "last" to absoluteDate(levels.to, lang),
                "year" to levels.to.substringBefore('-'),
            ),
        )
    }

    /** The usual day by the clock hour, each at the fullest it gets. */
    fun hours(usual: UsualAt): List<ParkingHour> =
        (0 until HOURS).mapNotNull { hour ->
            val percent = (hour * HOUR until (hour + 1) * HOUR).mapNotNull(usual.day::level).maxOrNull() ?: return@mapNotNull null
            val band = parkingBand(percent)
            val start = instantOn(date, hourMinute(hour * HOUR), zone)
            ParkingHour(
                label = if (hour % LABEL_EVERY == 0) clockTime(start, zone, clock) else null,
                percent = percent,
                band = band,
                here = usual.minute / HOUR == hour,
                spoken = said(lang, "${fullTime(start, zone, clock, lang)} · ${tr(lang, band.wordKey)}"),
            )
        }

    fun live(
        open: Int,
        updated: String,
        age: Long,
    ): Line {
        val shown = line(if (open == 0) tr(lang, "parking.openNone") else tr(lang, "parking.open", "n" to open), updated)
        if (age == 0L) return shown
        return shown.copy(spoken = said(lang, "${shown.title} · ${tr(lang, "parking.liveMinutesSpoken", "n" to age)}"))
    }

    private fun rate(p: PaidHours): List<String> =
        listOfNotNull(
            tr(
                lang,
                "parking.rate",
                "hourly" to dollars(p.hourlyCents),
                "daily" to dollars(p.dailyCents),
                "days" to dayList(p.days, lang),
                "start" to time(p.start),
                "end" to time(p.end),
            ),
            p.mobileFeeCents.takeIf { it > 0 }?.let { tr(lang, "parking.mobileFee", "fee" to dollars(it)) },
        )

    private fun waysToPay(pay: ParkingPay): List<String> =
        listOfNotNull(
            tr(lang, "parking.payMachine").takeIf { pay.machine },
            pay.app?.let { tr(lang, "parking.payApp", "app" to it) },
            pay.text?.let { tr(lang, "parking.payText", "word" to it.word, "to" to it.to, "zone" to it.zone) },
        )

    fun facts(full: List<String>) =
        ParkingFacts(
            price =
                when {
                    rule == null -> {
                        listOf(tr(lang, "parking.priceUnknown"))
                    }

                    rule.paid.isEmpty() -> {
                        listOf(tr(lang, "parking.free"))
                    }

                    else -> {
                        rule.paid.flatMap(::rate) +
                            listOfNotNull(tr(lang, "parking.exemptAdaEv").takeIf { "adaEv" in rule.exempt })
                    }
                },
            pay =
                lot.pay
                    ?.takeUnless { rule?.paid.isNullOrEmpty() }
                    ?.let(::waysToPay)
                    .orEmpty(),
            spaces = listOfNotNull(spaces, evs, lot.spaces.motorcycles?.let { tr(lang, "parking.motorcycles", "n" to it) }),
            full = full,
            validate = emptyList(),
            source = listOf(lot.source.checkedLine(lang)),
            sourceUrl = lot.source.url,
        )
}

private fun ParkingSource.checkedLine(lang: String): String =
    tr(lang, "parking.checked", "name" to name, "date" to absoluteDate(checked, lang), "year" to checked.substringBefore('-'))

/**
 * The line for a garage that validates the ticket: where it is and where to
 * validate. Null once what is saved is too old to send a car there.
 *
 * Flow: docs/flows/parking.md#say-where-to-validate
 */
private fun garageText(
    doc: ParkingDoc,
    terminal: String,
    now: Instant,
    fetchedAt: Instant,
    lang: String,
): ParkingText? {
    val garage =
        doc.garages
            .firstOrNull { it.terminal == terminal }
            ?.takeUnless { isOld(it.source, now, fetchedAt, localDate(now, doc.timeZone)) }
            ?: return null
    val title = tr(lang, "parking.garage", "address" to garage.address)
    val detail = tr(lang, "parking.validate")
    return ParkingText(
        live = false,
        title = title,
        detail = detail,
        spoken = said(lang, "$title · $detail"),
        fill = null,
        hours = emptyList(),
        facts =
            ParkingFacts(
                price =
                    listOfNotNull(
                        tr(lang, "parking.freeValidated", "n" to garage.freeHours),
                        tr(lang, "parking.noOvernight").takeUnless { garage.overnight },
                    ),
                pay = emptyList(),
                spaces = emptyList(),
                full = emptyList(),
                validate = listOf(tr(lang, "parking.takeTicket")),
                source = listOf(garage.source.checkedLine(lang)),
                sourceUrl = garage.source.url,
            ),
        demo = false,
        nextChange = null,
    )
}

/**
 * The parking line for a [terminal] and its details, or null where no lot or
 * garage is listed. A live count comes first, then how full the lot usually is when the
 * rider gets there, then the price.
 * [at]: when the rider reaches the lot. [fetchedAt]: when this device got
 * [doc].
 *
 * Flow: docs/flows/parking.md#say-the-strongest-thing-that-is-known
 */
@Suppress("LongParameterList") // The spec's signature.
fun parkingText(
    doc: ParkingDoc,
    terminal: String,
    at: Instant,
    now: Instant,
    fetchedAt: Instant,
    clock: ClockFormat,
    lang: String = ENGLISH,
): ParkingText? {
    val lot = doc.lots.firstOrNull { it.terminal == terminal } ?: return garageText(doc, terminal, now, fetchedAt, lang)
    val zone = doc.timeZone
    val today = localDate(now, zone)
    val rule = ruleOn(lot, localDate(at, zone), now, fetchedAt, today)
    val words = ParkingWords(lot, rule, at, today, zone, clock, lang)

    val general = liveCount(doc, lot.id, "general", now)
    val usual = usualAt(doc, lot.id, at)
    val live = general != null && Duration.between(now, at) <= Duration.ofMinutes(LIVE_AHEAD_MINUTES)
    val line =
        when {
            live -> words.live(general.open, general.updated(now, lang), general.age(now))
            usual != null -> words.usual(usual)
            else -> words.price()
        }
    val counts = general?.let { listOf(it to it.words(lang)) + otherCounts(doc, lot, now, lang) }.orEmpty()
    val full = countLines(counts, now, lang) + usual?.let(words::usualFacts).orEmpty()
    // A rider due there now is due there a minute later in a minute.
    val dueNow = usual?.takeIf { at <= now }?.let { now.truncatedTo(ChronoUnit.MINUTES).plus(1, ChronoUnit.MINUTES) }
    return ParkingText(
        live = live,
        title = line.title,
        detail = line.detail,
        spoken = line.spoken,
        fill = if (live) general.fill() else usual?.let { ParkingFill(it.percent, it.band, live = false) },
        hours = usual?.let(words::hours).orEmpty(),
        facts = words.facts(full.ifEmpty { listOf(tr(lang, "parking.noData")) }),
        demo = (general != null && doc.live.synthetic) || (usual != null && doc.usual.synthetic),
        nextChange = (counts.map { (count, _) -> count.nextChange(now) } + listOfNotNull(dueNow)).minOrNull(),
    )
}

/** `32 of 100 open`. */
private fun LiveCount.words(lang: String): String =
    total?.let { tr(lang, "parking.openOf", "n" to open, "total" to it) } ?: tr(lang, "parking.openPlain", "n" to open)

private fun LiveCount.fill(): ParkingFill? {
    if (total == null || total == 0) return null
    val percent = maxOf(0, (total - open) * PERCENT / total)
    return ParkingFill(percent, parkingBand(percent), live = true)
}

/** EV and accessible spaces. Asked for only with a general count: without one, how full the lot is isn't known. */
private fun otherCounts(
    doc: ParkingDoc,
    lot: ParkingLot,
    now: Instant,
    lang: String,
): List<Pair<LiveCount, String>> =
    listOf("ev" to "parking.openEv", "ada" to "parking.openAda").mapNotNull { (kind, key) ->
        liveCount(doc, lot.id, kind, now)?.let { it to tr(lang, key, "n" to it.open) }
    }

/** Each count's words, then its age; counts of the same age share one line for it. */
private fun countLines(
    counts: List<Pair<LiveCount, String>>,
    now: Instant,
    lang: String,
): List<String> =
    counts.flatMapIndexed { i, (count, words) ->
        val updated = count.updated(now, lang)
        val shared = counts.getOrNull(i + 1)?.first?.updated(now, lang) == updated
        if (shared) listOf(words) else listOf(words, updated)
    }
