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
import java.time.Duration
import java.time.Instant

/** The details' lines, by heading. */
data class ParkingFacts(
    val price: List<String>,
    /** Empty where the ways to pay aren't known or there is nothing to pay. */
    val pay: List<String>,
    val spaces: List<String>,
    val full: List<String>,
    val source: List<String>,
    val sourceUrl: String,
)

data class ParkingText(
    /** The line is a live count; else it is the lot's price and size. */
    val live: Boolean,
    val title: String,
    val detail: String?,
    val spoken: String,
    val facts: ParkingFacts,
    /** An invented reading is shown: mark it Demo. */
    val demo: Boolean,
    /** When a live reading's words next change; null without one. */
    val nextChange: Instant?,
)

/** The headings of the details, in order. */
data class ParkingLabels(
    val price: String,
    val pay: String,
    val spaces: String,
    val full: String,
    val source: String,
)

fun parkingLabels(lang: String = ENGLISH) =
    ParkingLabels(
        price = tr(lang, "parking.labelPrice"),
        pay = tr(lang, "parking.labelPay"),
        spaces = tr(lang, "parking.labelSpaces"),
        full = tr(lang, "parking.labelFull"),
        source = tr(lang, "parking.labelSource"),
    )

/** A saved copy older than this says no price. */
private const val COPY_MAX_DAYS = 14L

/** Nor does a lot whose source was last checked longer ago than this. */
private const val CHECKED_MAX_DAYS = 90L
private const val LIVE_MAX_MINUTES = 20L

/** A live count is the line only for a lot reached this soon. */
private const val LIVE_AHEAD_MINUTES = 60L
private val CLOCK_SLACK = Duration.ofMinutes(1)
private const val CENTS = 100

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

/** The rule that holds on [date], or null: then the price is unknown, never free. */
private fun ruleOn(
    lot: ParkingLot,
    date: String,
    now: Instant,
    fetchedAt: Instant,
    today: String,
): ParkingRule? {
    val old = Duration.between(fetchedAt, now) > Duration.ofDays(COPY_MAX_DAYS) || daysBetween(lot.source.checked, today) > CHECKED_MAX_DAYS
    if (old) return null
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
            source =
                listOf(
                    tr(
                        lang,
                        "parking.checked",
                        "name" to lot.source.name,
                        "date" to absoluteDate(lot.source.checked, lang),
                        "year" to lot.source.checked.substringBefore('-'),
                    ),
                ),
            sourceUrl = lot.source.url,
        )
}

/**
 * The parking line for a [terminal] and its details, or null where no lot is
 * listed. A live count comes first, then the price when the rider gets there.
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
    val lot = doc.lots.firstOrNull { it.terminal == terminal } ?: return null
    val zone = doc.timeZone
    val today = localDate(now, zone)
    val rule = ruleOn(lot, localDate(at, zone), now, fetchedAt, today)
    val words = ParkingWords(lot, rule, at, today, zone, clock, lang)

    val general = liveCount(doc, lot.id, "general", now)
    return if (general == null) {
        val line = words.price()
        val facts = words.facts(listOf(tr(lang, "parking.noData")))
        ParkingText(false, line.title, line.detail, line.spoken, facts, demo = false, nextChange = null)
    } else {
        withCount(doc, lot, words, general, at, now, lang)
    }
}

/** The text with [general], a count that is still live: in the line when the rider gets there soon, else in the details. */
@Suppress("LongParameterList") // parkingText's inputs, and the count it found.
private fun withCount(
    doc: ParkingDoc,
    lot: ParkingLot,
    words: ParkingWords,
    general: LiveCount,
    at: Instant,
    now: Instant,
    lang: String,
): ParkingText {
    val live = Duration.between(now, at) <= Duration.ofMinutes(LIVE_AHEAD_MINUTES)
    val line = if (live) words.live(general.open, general.updated(now, lang), general.age(now)) else words.price()
    val open =
        general.total?.let { tr(lang, "parking.openOf", "n" to general.open, "total" to it) }
            ?: tr(lang, "parking.openPlain", "n" to general.open)
    // Without a general count, how full the lot is isn't known, so no other kind is listed.
    val kinds =
        listOf("ev" to "parking.openEv", "ada" to "parking.openAda").mapNotNull { (kind, key) ->
            liveCount(doc, lot.id, kind, now)?.let { it to tr(lang, key, "n" to it.open) }
        }
    val counts = listOf(general to open) + kinds
    // Counts of the same age share one line for it.
    val full =
        counts.flatMapIndexed { i, (count, words) ->
            val updated = count.updated(now, lang)
            val shared = counts.getOrNull(i + 1)?.first?.updated(now, lang) == updated
            if (shared) listOf(words) else listOf(words, updated)
        }
    return ParkingText(
        live = live,
        title = line.title,
        detail = line.detail,
        spoken = line.spoken,
        facts = words.facts(full),
        demo = doc.live.synthetic,
        nextChange = counts.minOf { (count, _) -> count.nextChange(now) },
    )
}
