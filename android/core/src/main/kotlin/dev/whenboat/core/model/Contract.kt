// Models that mirror service/contracts/openapi.yaml field for field. Instants
// stay as the RFC 3339 strings the service sends (with the region's offset);
// the engine parses them where it needs instants. Keep names identical to the
// contract and to the TypeScript and Swift ports.
package dev.whenboat.core.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** RFC 3339 instant with offset, e.g. `2026-12-07T17:20:00-08:00`. */
typealias IsoDateTime = String

/** Service date `YYYY-MM-DD` in the region's zone. */
typealias IsoDate = String

@Serializable
data class TerminalRef(
    val id: String,
    val name: String,
    val shortName: String,
)

@Serializable
enum class SailingStatus {
    @SerialName("scheduled")
    Scheduled,

    @SerialName("cancelled")
    Cancelled,

    @SerialName("skipped")
    Skipped,
}

/** GTFS pickup_type / drop_off_type 0, 2, 3, 1. */
@Serializable
enum class StopAccess {
    @SerialName("normal")
    Normal,

    @SerialName("phone")
    Phone,

    @SerialName("coordinate")
    Coordinate,

    @SerialName("none")
    None,
}

@Serializable
enum class DateStatus {
    @SerialName("service")
    Service,

    @SerialName("noService")
    NoService,

    @SerialName("notCovered")
    NotCovered,

    @SerialName("unknown")
    Unknown,
}

@Serializable
enum class RealtimeStatus {
    @SerialName("none")
    None,

    @SerialName("fresh")
    Fresh,

    @SerialName("stale")
    Stale,

    @SerialName("unavailable")
    Unavailable,
}

/** `unconfirmed`: the operator's alert has gone, and nothing says service is back. */
@Serializable
enum class SuspensionState {
    @SerialName("suspended")
    Suspended,

    @SerialName("unconfirmed")
    Unconfirmed,
}

/** What the operator's alert calls the service. */
@Serializable
enum class SuspendedService {
    @SerialName("ferry")
    Ferry,

    @SerialName("shuttle")
    Shuttle,
}

/** What the operator's alert says about a sailing: it may not run (docs/domain/suspensions.md). */
@Serializable
data class BoatSuspension(
    val state: SuspensionState,
    val service: SuspendedService,
)

@Serializable
data class Sailing(
    val id: String,
    val serviceDate: IsoDate,
    val tripId: String,
    val routeId: String,
    val scheduledDeparture: IsoDateTime,
    val scheduledArrival: IsoDateTime?,
    val predictedDeparture: IsoDateTime?,
    val predictionObservedAt: IsoDateTime?,
    val status: SailingStatus,
    val boarding: StopAccess,
    val alighting: StopAccess,
    val alertIds: List<String>,
    /** The gate the boat boards at (`G`), where the from-terminal has gates. Display only. */
    val gate: String? = null,
    /** Set on this device from the operator's alerts (`marked`): the boat may not run. */
    val suspension: BoatSuspension? = null,
)

/** `[start, end)` service dates. */
@Serializable
data class Coverage(
    val start: IsoDate,
    val end: IsoDate,
)

@Serializable
data class ScheduleSource(
    val id: String,
    val name: String,
    val feedVersion: String?,
    val url: String?,
)

@Serializable
data class ScheduleInfo(
    val version: String,
    val synthetic: Boolean,
    val source: ScheduleSource,
    val coverage: Coverage?,
    /** In a day file: every operator. On a board: the pair's operators. Absent: one operator, [source]. */
    val operators: List<ScheduleOperator>? = null,
)

/** One operator's part of a schedule version (multi-operator versions, or carried-forward dates). */
@Serializable
data class ScheduleOperator(
    val id: String,
    val name: String,
    /** Service dates this operator's sailings are published for, `[start, end)`. */
    val coverage: Coverage,
    /** First date repeating the operator's standing weekly pattern instead of its feed's calendar, or null. */
    val carriedForwardFrom: IsoDate? = null,
    val realtime: Boolean,
)

@Serializable
data class BoardRealtime(
    val status: RealtimeStatus,
    val observedAt: IsoDateTime?,
    val fetchedAt: IsoDateTime?,
)

@Serializable
data class DateEntry(
    val date: IsoDate,
    val status: DateStatus,
    /** `true` when the date's sailings for this pair repeat a standing weekly pattern; absent otherwise. */
    val carriedForward: Boolean? = null,
)

@Serializable
data class ActivePeriod(
    val start: IsoDateTime? = null,
    val end: IsoDateTime? = null,
)

@Serializable
data class Alert(
    val id: String,
    val header: String,
    val description: String?,
    val url: String?,
    val effect: String?,
    val activePeriods: List<ActivePeriod>,
)

@Serializable
data class DepartureBoard(
    val apiVersion: Int,
    val region: String,
    val timeZone: String,
    val from: TerminalRef,
    val to: TerminalRef,
    val generatedAt: IsoDateTime,
    val schedule: ScheduleInfo,
    val realtime: BoardRealtime,
    val dates: List<DateEntry>,
    val sailings: List<Sailing>,
    val alerts: List<Alert>,
)

// ---- Day files -------------------------------------------------------------

@Serializable
enum class DayStatus {
    @SerialName("service")
    Service,

    @SerialName("noService")
    NoService,
}

@Serializable
data class DayStop(
    val terminal: String,
    val stopId: String,
    val arrival: IsoDateTime?,
    val departure: IsoDateTime?,
    val pickup: StopAccess,
    val dropOff: StopAccess,
    /** The gate the boat uses at the terminal (`G`), where the terminal has gates. */
    val gate: String? = null,
)

@Serializable
data class DayTrip(
    val tripId: String,
    val routeId: String,
    val headsign: String? = null,
    val stops: List<DayStop>,
    /** The operator running the trip (multi-operator versions). */
    val operator: String? = null,
)

@Serializable
data class DayFile(
    val apiVersion: Int,
    val region: String,
    val date: IsoDate,
    val status: DayStatus,
    val timeZone: String,
    val schedule: ScheduleInfo,
    val trips: List<DayTrip>,
    /** Operators whose sailings on this date repeat a standing weekly pattern. */
    val carriedForward: List<String>? = null,
)

// ---- Realtime --------------------------------------------------------------

@Serializable
enum class RealtimeTripStatus {
    @SerialName("scheduled")
    Scheduled,

    @SerialName("cancelled")
    Cancelled,
}

@Serializable
data class RealtimeStop(
    val terminal: String,
    val predictedDeparture: IsoDateTime?,
    val skipped: Boolean,
)

@Serializable
data class RealtimeTrip(
    val serviceDate: IsoDate,
    val tripId: String,
    val status: RealtimeTripStatus,
    val observedAt: IsoDateTime?,
    val stops: List<RealtimeStop>,
)

@Serializable
data class RealtimeAlert(
    val id: String,
    val header: String,
    val description: String?,
    val url: String?,
    val effect: String?,
    val activePeriods: List<ActivePeriod>,
    val routes: List<String>,
    val terminals: List<String>,
) {
    fun toAlert() = Alert(id, header, description, url, effect, activePeriods)
}

@Serializable
data class RealtimeDoc(
    val apiVersion: Int,
    val region: String,
    val status: RealtimeStatus,
    val observedAt: IsoDateTime?,
    val fetchedAt: IsoDateTime?,
    val trips: List<RealtimeTrip>,
    val alerts: List<RealtimeAlert>,
)

// ---- Discovery -------------------------------------------------------------

@Serializable
data class ManifestSource(
    val id: String,
    val name: String,
    val feedVersion: String?,
    val url: String?,
    val fetchedAt: IsoDateTime? = null,
    val sha256: String? = null,
)

@Serializable
data class ManifestSchedule(
    val version: String,
    val synthetic: Boolean,
    val source: ManifestSource,
    val coverage: Coverage?,
    val publishedAt: IsoDateTime? = null,
    /** Each operator's own range, with several operators or carried-forward dates. */
    val operators: List<ScheduleOperator>? = null,
)

@Serializable
data class ManifestRealtime(
    val supported: Boolean,
    val status: RealtimeStatus,
    val observedAt: IsoDateTime?,
    val pollSeconds: Int? = null,
)

@Serializable
data class License(
    val name: String? = null,
    val url: String? = null,
)

@Serializable
data class Operator(
    val id: String,
    val name: String,
    val url: String,
    val attribution: String,
    val license: License? = null,
)

@Serializable
data class ManifestLinks(
    val terminals: String,
    /** URI template containing `{date}`. */
    val day: String,
    val realtime: String,
    /** Operator alerts and WhenBoat advisories; absent on older servers (clients then use `/v1/regions/{region}/alerts`). */
    val alerts: String? = null,
    /** Only where the service has parking (docs/domain/parking.md). */
    val parking: String? = null,
    /** Only where the service has past passenger counts (docs/flows/how-full.md). */
    val busy: String? = null,
    /** Delays and cancellations for clients that show their 511.org credit; only where the service has them. */
    val trips: String? = null,
)

@Serializable
data class Manifest(
    val apiVersion: Int,
    val region: String,
    val name: String,
    val timeZone: String,
    val schedule: ManifestSchedule,
    val realtime: ManifestRealtime,
    val operators: List<Operator>,
    val links: ManifestLinks,
) {
    /** Where the delays and cancellations are; null without any. */
    val realtimeLink: String? get() = links.trips ?: links.realtime.takeIf { realtime.supported }
}

@Serializable
data class Upstream(
    val stopIds: List<String> = emptyList(),
)

@Serializable
data class Terminal(
    val id: String,
    val name: String,
    val shortName: String,
    val operator: String,
    val url: String? = null,
    val wheelchairBoarding: Boolean? = null,
    val destinations: List<String>,
    val upstream: Upstream? = null,
    /** Every operator serving the terminal (multi-operator versions); absent means `[operator]`. */
    val operators: List<String>? = null,
) {
    fun ref() = TerminalRef(id, name, shortName)

    /** The catalog entry as the board builder reads it. */
    fun pairTerminal() = PairTerminal(id, name, shortName, operator, operators, destinations)
}

/**
 * A terminal as the catalog lists it. Without [operator] and [operators] it
 * names no operator: the pair's operators are then unknown and the board is
 * built without any of the several-operator rules.
 */
@Serializable
data class PairTerminal(
    val id: String,
    val name: String,
    val shortName: String,
    val operator: String? = null,
    val operators: List<String>? = null,
    val destinations: List<String>? = null,
) {
    constructor(ref: TerminalRef) : this(ref.id, ref.name, ref.shortName)

    fun ref() = TerminalRef(id, name, shortName)
}

@Serializable
data class RetiredTerminal(
    val id: String,
    val replacedBy: String?,
)

@Serializable
data class TerminalCatalog(
    val apiVersion: Int,
    val region: String,
    val scheduleVersion: String,
    val terminals: List<Terminal>,
    val retired: List<RetiredTerminal>,
)

// ---- Telemetry -------------------------------------------------------------

@Serializable
enum class TelemetrySource {
    @SerialName("commute")
    Commute,

    @SerialName("browse")
    Browse,

    @SerialName("reminder")
    Reminder,
}

@Serializable
data class TelemetryEvent(
    val type: String = "route",
    val region: String,
    val from: String,
    val to: String,
    val source: TelemetrySource? = null,
)

@Serializable
data class TelemetryBatch(
    val schema: Int = 1,
    val platform: String = "android",
    val appVersion: String,
    val events: List<TelemetryEvent>,
)
