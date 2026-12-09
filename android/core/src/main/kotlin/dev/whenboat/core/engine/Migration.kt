// Saved commutes to the commute model (docs/domain/commute-model.md section
// 8): `tripFromCommutes`, pinned by service/fixtures/migration/cases.json
// (fixture plan H) with the web's and Apple's twins. Pure: no clock, no I/O.
// The app's settings migration (app `TripMigration.kt`) maps its own stored
// shape onto [LegacyCommuteSettings] and back.
package dev.whenboat.core.engine

/** One commute leg as the engine used it. */
data class LegacyLeg(
    /** Door to gate; a drive's parking included. */
    val accessMinutes: Int,
    val marginMinutes: Int,
    /** `walk`, `drive`, or a way with no estimate (`bike`, `transit`, `other`). */
    val mode: String,
    /** Terminal-local `HH:MM`. */
    val start: String,
    val end: String,
)

data class LegacyCommute(
    val id: String,
    val home: String,
    val work: String,
    /** Leaves from [home]. */
    val morning: LegacyLeg,
    /** Leaves from [work]. */
    val evening: LegacyLeg,
)

data class LegacyBrowse(
    val pair: TripPair?,
    val accessMinutes: Int,
    val marginMinutes: Int,
    /** `Getting there when browsing`: `walk` or `drive`. */
    val mode: String = "walk",
)

/** Every platform's saved commutes and settings, in one neutral shape. */
data class LegacyCommuteSettings(
    val commutes: List<LegacyCommute>,
    val defaultCommuteId: String?,
    /** With no default id the first commute seeds (the apps), or none does (the web board). */
    val firstIsDefault: Boolean,
    val browse: LegacyBrowse?,
    /** Woodstock's minutes to each dock, else null. */
    val dockMinutes: Map<String, Int>?,
    val headsUp: Boolean,
    /** `Estimate from my location`. */
    val useLocation: Boolean,
)

/**
 * A terminal's migrated time; [drove]: a drive leg left from it, so it keeps
 * the boarding line; [gettingThere]: its own Drive, when the legs mix walking
 * and driving and every walk or drive leg from it drove (per terminal since
 * 2026-12-08), else null.
 */
data class MigratedTime(
    val typedMinutes: Int,
    val ownTime: Boolean,
    val drove: Boolean,
    val gettingThere: GettingThere? = null,
)

/** One seeded memory entry, dated the day before the migration by the caller. */
data class MigratedEntry(
    val from: String,
    val to: String,
    /** Minutes of the terminal's day. */
    val at: Int,
    val picked: Boolean,
)

data class MigratedTrip(
    val useLocation: Boolean,
    val bufferMinutes: Int,
    val gettingThere: GettingThere,
    val gettingThereAsked: Boolean,
    /** In the order written: the seed commute's legs first. */
    val terminals: Map<String, MigratedTime>,
    val carriedMinutes: Int?,
    val seed: TripPair?,
    val seedEntries: List<MigratedEntry>,
    val setupShown: Boolean,
    val headsUpNote: Boolean,
)

private const val DEFAULT_MINUTES = 10
private const val DAY_MINUTES = 1440
private const val QUARTER = 15
private const val MORNING = 8 * 60
private const val EVENING = 17 * 60
private const val NOON = 12 * 60

private fun hhmm(s: String): Int? {
    val p = s.split(":").mapNotNull { it.toIntOrNull() }
    @Suppress("MagicNumber")
    return p.takeIf { it.size == 2 }?.let { it[0] * 60 + it[1] }
}

/** The middle of a window, rounded down to 15 minutes, read forwards across midnight (22:00–01:00 → 23:30). */
@Suppress("ReturnCount") // Two unreadable ends, then the middle.
private fun LegacyLeg.middle(fallback: Int): Int {
    val a = hhmm(start) ?: return fallback
    var b = hhmm(end) ?: return fallback
    if (b < a) b += DAY_MINUTES
    val mid = ((a + b) / 2) % DAY_MINUTES
    return mid - mid % QUARTER
}

private val LegacyLeg.estimated: Boolean get() = mode == "walk" || mode == "drive"

/**
 * Saved commutes → the commute model. Every rule keeps section 8's promise
 * that no route's leave-by moves later on the day of the update: each
 * terminal keeps the longest time any leg had (and the line when any leg
 * drove), a changed browse time is carried to every terminal, and the buffer
 * is the largest margin anywhere.
 */
@Suppress("CyclomaticComplexMethod", "LongMethod") // The fixture's rules, one by one.
fun tripFromCommutes(legacy: LegacyCommuteSettings): MigratedTrip {
    val chosen =
        legacy.commutes.firstOrNull { it.id == legacy.defaultCommuteId }
            ?: legacy.commutes.firstOrNull().takeIf { legacy.firstIsDefault }
    val ordered = listOfNotNull(chosen) + legacy.commutes.filter { it !== chosen }

    val terminals = LinkedHashMap<String, MigratedTime>()

    fun fill(
        terminal: String,
        leg: LegacyLeg,
    ) {
        val had = terminals[terminal]
        val time = MigratedTime(maxOf(0, leg.accessMinutes), !leg.estimated, leg.mode == "drive")
        val longer = if (had == null || time.typedMinutes > had.typedMinutes) time else had
        terminals[terminal] = longer.copy(drove = time.drove || had?.drove == true)
    }
    ordered.forEach {
        fill(it.home, it.morning)
        fill(it.work, it.evening)
    }
    val docks = legacy.dockMinutes.orEmpty()
    docks.toSortedMap().forEach { (id, m) -> terminals.putIfAbsent(id, MigratedTime(maxOf(0, m), ownTime = false, drove = false)) }

    val browse = legacy.browse
    val carried = browse?.accessMinutes?.takeIf { docks.isEmpty() && it != DEFAULT_MINUTES }
    if (browse?.pair != null && carried != null) {
        listOf(
            browse.pair.from,
            browse.pair.to,
        ).forEach { terminals.putIfAbsent(it, MigratedTime(carried, ownTime = false, drove = false)) }
    }

    val legs =
        legacy.commutes
            .flatMap { listOf(it.morning, it.evening) }
            .filter { it.estimated }
            .map { it.mode }
            .distinct()
    val byCar = legs.isEmpty() && legacy.useLocation && browse?.mode == "drive"
    val gettingThere =
        when {
            byCar -> GettingThere.Drive

            // Drive only when every leg drove; a mix is the walk (never assume a car; `Walk or drive` was removed in
            // 1.1). A drive leg's terminal keeps `drove`, so its boarding line stays.
            legs == listOf("drive") -> GettingThere.Drive

            else -> GettingThere.Walk
        }
    // A mix: a terminal whose walk and drive legs all drove gets its own Drive (the owner drives to Seaplane and walks
    // from the Ferry Building); one walked to as well stays on the default walk, with the line from `drove`.
    if (gettingThere == GettingThere.Walk && "drive" in legs) {
        val drives = LinkedHashMap<String, Boolean>()
        legacy.commutes.forEach { c ->
            listOf(c.home to c.morning, c.work to c.evening)
                .filter { (_, leg) -> leg.estimated }
                .forEach { (from, leg) -> drives[from] = (drives[from] ?: true) && leg.mode == "drive" }
        }
        drives.filterValues { it }.keys.forEach { id -> terminals[id]?.let { terminals[id] = it.copy(gettingThere = GettingThere.Drive) } }
    }

    val margins =
        legacy.commutes.flatMap { listOf(it.morning.marginMinutes, it.evening.marginMinutes) } + listOfNotNull(browse?.marginMinutes)

    val entries = mutableListOf<MigratedEntry>()
    if (chosen != null) {
        entries += MigratedEntry(chosen.home, chosen.work, chosen.morning.middle(MORNING), picked = false)
        entries += MigratedEntry(chosen.work, chosen.home, chosen.evening.middle(EVENING), picked = false)
        browse?.pair?.takeIf { b -> b.from != b.to && entries.none { it.from == b.from && it.to == b.to } }?.let { b ->
            entries += MigratedEntry(b.from, b.to, NOON, picked = true)
        }
    }
    return MigratedTrip(
        useLocation = legacy.useLocation,
        // A margin the rider had is kept, 0 included; with none ever stored, the new-install default.
        bufferMinutes = maxOf(0, margins.maxOrNull() ?: PaceTuning.BUFFER_DEFAULT_MINUTES),
        gettingThere = gettingThere,
        gettingThereAsked = legs.isNotEmpty() || byCar,
        terminals = terminals,
        carriedMinutes = carried,
        seed = chosen?.let { TripPair(it.home, it.work) } ?: browse?.pair,
        seedEntries = entries,
        setupShown = legacy.useLocation,
        headsUpNote = legacy.headsUp,
    )
}

/** What [gettingThereMigration] reads of one terminal: whether a migrated drive leg left from it, and its own way. */
data class TerminalWay(
    val drove: Boolean = false,
    val gettingThere: String? = null,
)

/** A stored app-wide `Getting there` in the per-terminal model: the default, and every terminal's own way. */
data class GettingThereMigrated(
    val gettingThere: String,
    val choices: Map<String, String>,
)

/**
 * A stored app-wide `Getting there` in the per-terminal model (migration
 * `gettingThere`; owner decision 2026-12-08, "Yes, per terminal"). A stored
 * `auto` (`Walk or drive`, removed in 1.1): the default becomes walk, and
 * every terminal the rider has driven to ([TerminalWay.drove], or a look in
 * [memory] that used the drive estimate) with no way of its own gets Drive.
 * Any other value is the default as it is. [GettingThereMigrated.choices]
 * holds every terminal's own way afterwards. Pure; a second run changes nothing.
 */
fun gettingThereMigration(
    gettingThere: String,
    terminals: Map<String, TerminalWay>,
    memory: List<TripEntry>,
): GettingThereMigrated {
    val own = terminals.mapNotNull { (id, t) -> t.gettingThere?.let { id to it } }.toMap()
    if (gettingThere != "auto") return GettingThereMigrated(gettingThere, own)
    val driven = terminals.filterValues { it.drove }.keys + memory.filter { it.est?.mode == TravelMode.Drive }.map { it.from }
    return GettingThereMigrated(GettingThere.Walk.wire, driven.associateWith { GettingThere.Drive.wire } + own)
}
