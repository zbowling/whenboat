// The trip memory, the pick and when setup was shown: one small file on this
// device (docs/domain/commute-model.md "Stored shape", "Trip memory"), and the
// decision the widget and the tile follow, in its own file. Both live under
// noBackupFilesDir: outside Auto Backup and device transfer (the backup rules
// include settings.json only), never synced, never sent. They are the only
// two places anything derived from location is written, and neither ever
// holds a fix's coordinate, accuracy, distance, speed or time. The too-far
// flag (a terminal, a way and a time) has its own file there too. The places
// a rider pins on a map (TripEnds.kt) are in the first one: their own choice,
// not where they are.
package dev.whenboat.app.trips

import dev.whenboat.app.data.StoreJson
import dev.whenboat.core.engine.Decision
import dev.whenboat.core.engine.DecisionLeg
import dev.whenboat.core.engine.Pick
import dev.whenboat.core.engine.TooFarFlag
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripEstimate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonElement
import java.io.File
import java.io.IOException
import java.time.Instant

@Serializable
data class StoredEstimate(
    val mode: String,
    val hi: Int,
    val floor: Int,
)

/** One remembered trip as stored: exactly the engine's eleven fields. */
@Serializable
data class StoredEntry(
    val date: String,
    val near: String? = null,
    val from: String,
    val to: String,
    val firstAt: Int,
    val lastAt: Int,
    val boatAt: Int? = null,
    val picked: Boolean = false,
    val guessed: Boolean = false,
    val est: StoredEstimate? = null,
    val seeded: Boolean = false,
)

@Serializable
data class StoredPick(
    val from: String,
    val to: String,
    val setAt: Long,
    val lastShownAt: Long,
    val at: List<String> = emptyList(),
)

@Serializable
data class StoredSetup(
    val askedAt: Long? = null,
)

/** `Not your trip? Tap to change.`: until the rider's first pick or the third visit, then never again. */
@Serializable
data class StoredHint(
    val visits: Int = 0,
    val done: Boolean = false,
)

@Serializable
data class TripFile(
    val setup: StoredSetup = StoredSetup(),
    val trips: List<StoredEntry> = emptyList(),
    val pick: StoredPick? = null,
    val hint: StoredHint = StoredHint(),
    /** The travel table (`tt-…`) the trips' estimates came from; null before one was kept. */
    val estimatesTable: String? = null,
    /** Both ends of the trip (StoredEnds.kt); null before the rider set one. */
    val ends: JsonElement? = null,
)

@Serializable
data class StoredLeg(
    val at: Long,
    val from: String,
    val to: String,
    val minutes: Int,
    val mode: String? = null,
)

@Serializable
data class StoredDecision(
    val madeAt: Long,
    val timeline: List<StoredLeg> = emptyList(),
)

/** The too-far flag as stored: a terminal, a way and a time (epoch seconds), and its version. */
@Serializable
data class StoredFlag(
    val v: Int,
    val terminal: String,
    val way: String,
    val takenAt: Long,
)

internal fun TooFarFlag.stored() = StoredFlag(v, terminal, way.wire, takenAt.epochSecond)

/** Null for a way this build doesn't know. */
internal fun StoredFlag.flag(): TooFarFlag? = TravelMode.of(way)?.let { TooFarFlag(terminal, it, Instant.ofEpochSecond(takenAt), v) }

/** The device file as the app uses it. Printed redacted: a log never carries a trip. */
data class TripDevice(
    val askedAt: Instant? = null,
    val memory: List<TripEntry> = emptyList(),
    val pick: Pick? = null,
    val hint: StoredHint = StoredHint(),
    /** The travel table (`tt-…`) the trips' estimates came from; null before one was kept. */
    val estimatesTable: String? = null,
    /** The saved places, where the rider leaves from and goes to, and the time they need to be there. */
    val ends: TripEnds = TripEnds(),
) {
    override fun toString(): String = "TripDevice(redacted)"

    /**
     * Learned usual times come from the trips' estimates, which are only as
     * good as the travel table that gave them (travel-time.md "Usual time and
     * the travel table"). When the loaded table [version] isn't the one they
     * came from, the estimates go, once, and the table is kept; a device with
     * none kept counts as a change. The trips themselves stay.
     */
    fun keepEstimates(version: String): TripDevice =
        if (estimatesTable == version) this else copy(memory = memory.map { it.copy(est = null) }, estimatesTable = version)
}

internal fun TripEntry.stored() =
    StoredEntry(
        date,
        near,
        from,
        to,
        firstAt,
        lastAt,
        boatAt,
        picked,
        guessed,
        est?.let {
            StoredEstimate(it.mode.wire, it.hi, it.floor)
        },
        seeded,
    )

internal fun StoredEntry.entry() =
    TripEntry(
        date,
        near,
        from,
        to,
        firstAt,
        lastAt,
        boatAt,
        picked,
        guessed,
        est?.let { e -> TravelMode.of(e.mode)?.let { TripEstimate(it, e.hi, e.floor) } },
        seeded,
    )

internal fun TripDevice.file() =
    TripFile(
        StoredSetup(askedAt?.toEpochMilli()),
        memory.map { it.stored() },
        pick?.let { StoredPick(it.from, it.to, it.setAt.toEpochMilli(), it.lastShownAt.toEpochMilli(), it.at) },
        hint,
        estimatesTable,
        ends.stored(),
    )

internal fun TripFile.device() =
    TripDevice(
        setup.askedAt?.let(Instant::ofEpochMilli),
        trips.map { it.entry() },
        pick?.let { Pick(it.from, it.to, Instant.ofEpochMilli(it.setAt), Instant.ofEpochMilli(it.lastShownAt), it.at) },
        hint,
        estimatesTable,
        ends.ends(),
    )

internal fun Decision.stored() =
    StoredDecision(madeAt.toEpochMilli(), timeline.map { StoredLeg(it.at.toEpochMilli(), it.from, it.to, it.minutes, it.mode?.wire) })

internal fun StoredDecision.decision() =
    Decision(
        Instant.ofEpochMilli(madeAt),
        timeline.map { DecisionLeg(Instant.ofEpochMilli(it.at), it.from, it.to, it.minutes, TravelMode.of(it.mode)) },
    )

/**
 * Reads and writes the two files. Everything is tolerant: a missing or
 * unreadable file is an empty memory (a new phone starts with one), never a
 * crash. Writes are whole-file and atomic (a temporary file, then a rename).
 */
class TripStore(
    private val file: File,
    private val decisionFile: File,
    private val flagFile: File = File(file.parentFile, "too-far-flag.json"),
) {
    private val lock = Mutex()
    private var loaded = false
    private val deviceState = MutableStateFlow(TripDevice())
    private val decisionState = MutableStateFlow<Decision?>(null)
    private val flagState = MutableStateFlow<TooFarFlag?>(null)

    /** The device file; empty until [load]. */
    val device: StateFlow<TripDevice> = deviceState.asStateFlow()

    /** The decision the widget and the tile follow; null until the app has decided. */
    val decision: StateFlow<Decision?> = decisionState.asStateFlow()

    /** What the app last said about being too far to walk or bike to the terminal, for the surfaces without location; null when none. */
    val tooFarFlag: StateFlow<TooFarFlag?> = flagState.asStateFlow()

    suspend fun load(): TripDevice =
        lock.withLock {
            if (!loaded) {
                withContext(Dispatchers.IO) {
                    deviceState.value = read(file) { StoreJson.decodeFromString(TripFile.serializer(), it).device() } ?: TripDevice()
                    decisionState.value = read(decisionFile) { StoreJson.decodeFromString(StoredDecision.serializer(), it).decision() }
                    flagState.value = read(flagFile) { StoreJson.decodeFromString(StoredFlag.serializer(), it).flag() }
                }
                loaded = true
            }
            deviceState.value
        }

    /** Changes the device file. A write that fails (a full disk) keeps the change in memory. */
    suspend fun update(transform: (TripDevice) -> TripDevice): TripDevice {
        load()
        return lock.withLock {
            val next = transform(deviceState.value)
            if (next != deviceState.value) {
                deviceState.value = next
                withContext(Dispatchers.IO) { write(file, StoreJson.encodeToString(TripFile.serializer(), next.file())) }
            }
            next
        }
    }

    suspend fun setDecision(decision: Decision?) {
        load()
        lock.withLock {
            if (decision == decisionState.value) return
            decisionState.value = decision
            withContext(Dispatchers.IO) {
                if (decision ==
                    null
                ) {
                    decisionFile.delete()
                } else {
                    write(decisionFile, StoreJson.encodeToString(StoredDecision.serializer(), decision.stored()))
                }
            }
        }
    }

    /** Saves the too-far flag, or clears it with null. */
    suspend fun setTooFarFlag(flag: TooFarFlag?) {
        load()
        lock.withLock {
            if (flag == flagState.value) return
            flagState.value = flag
            withContext(Dispatchers.IO) {
                if (flag == null) flagFile.delete() else write(flagFile, StoreJson.encodeToString(StoredFlag.serializer(), flag.stored()))
            }
        }
    }

    /** `Forget my trips`: the memory, the pick, the decision and the flag. When setup was shown and the saved places stay. */
    suspend fun forget() {
        update { it.copy(memory = emptyList(), pick = null) }
        setDecision(null)
        setTooFarFlag(null)
    }

    /** Reset: everything, so setup is shown again. */
    suspend fun clear() {
        load()
        lock.withLock {
            deviceState.value = TripDevice()
            decisionState.value = null
            flagState.value = null
            withContext(Dispatchers.IO) {
                file.delete()
                decisionFile.delete()
                flagFile.delete()
            }
        }
    }

    private fun <T> read(
        f: File,
        decode: (String) -> T,
    ): T? =
        try {
            if (f.exists()) decode(f.readText()) else null
        } catch (_: IOException) {
            null
        } catch (_: SerializationException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }

    private fun write(
        f: File,
        text: String,
    ) {
        try {
            f.parentFile?.mkdirs()
            val tmp = File(f.parentFile, f.name + ".tmp")
            tmp.writeText(text)
            if (!tmp.renameTo(f)) {
                f.writeText(text)
                tmp.delete()
            }
        } catch (_: IOException) {
            // A full disk: the app keeps answering from memory.
        }
    }
}
