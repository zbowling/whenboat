// The live countdown's one session (docs/domain/live-activity.md, "Android:
// Live Update"): which boat it follows, with the minutes it plans with, and
// the engine's `follow` (the floors, the latched rolls). iOS keeps `follow`
// in the Live Activity's content; Android has nowhere else to keep it across
// a process death, so it is one small file under noBackupFilesDir (outside
// Auto Backup and device transfer), deleted when the countdown ends. It never
// holds anything derived from location: a trip with location keeps its state
// in the trip controller's memory only (live/LiveTrips.kt). A trip writes
// here only that it runs (`onTrip`), its way of getting there (a setting) and,
// at its end, `dismissAt`; a trip started without location also the instant
// On my way was tapped.
package dev.whenboat.app.reminders

import dev.whenboat.app.data.StoreJson
import dev.whenboat.core.engine.LiveBoat
import dev.whenboat.core.engine.LiveFollow
import dev.whenboat.core.engine.LiveRoll
import dev.whenboat.core.engine.LiveTrip
import dev.whenboat.core.engine.RollReason
import dev.whenboat.core.engine.TravelMode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import java.io.File
import java.io.IOException
import java.time.Instant

/** What started the countdown. */
@Serializable
enum class LiveSource {
    /** A leave alert was armed (WhenBoat): it starts up to 3 hours before leave-by. */
    @SerialName("alert")
    Alert,

    /** `Show on Lock Screen`, with no alert needed (decision 16; Woodstock's next shuttle, 13a). */
    @SerialName("link")
    Link,
}

@Serializable
data class StoredBoat(
    val departure: Long,
    val floor: Long? = null,
)

@Serializable
data class StoredRoll(
    val from: String,
    val to: String,
    val reason: String,
)

/** The engine's `follow` without its trip: sailing ids, scheduled departures, floors and latched rolls. */
@Serializable
data class StoredFollow(
    val picked: String,
    val sailingId: String,
    val boats: Map<String, StoredBoat> = emptyMap(),
    val rolls: List<StoredRoll> = emptyList(),
)

@Serializable
data class LiveSession(
    val source: LiveSource,
    /** The armed reminder that started it ([LiveSource.Alert]); its removal ends the countdown. */
    val reminderKey: String? = null,
    /** The countdown's notification id: the reminder's (so the horn and a notice take its place), else its own. */
    val notificationId: Int,
    val fromId: String,
    val toId: String,
    val accessMinutes: Int,
    val marginMinutes: Int,
    /** A [TravelMode] wire value: what a trip started from it reads location for (walk, bike or drive). */
    val mode: String = TravelMode.Walk.wire,
    val follow: StoredFollow,
    /** Its alert has sounded (or was due): the countdown carries on without it, following the engine. */
    val sounded: Boolean = false,
    /** The rider tapped On my way: the trip controller owns the notification now. */
    val onTrip: Boolean = false,
    /** Only for a trip started without location: when On my way was tapped (epoch millis). */
    val tripStartedAt: Long? = null,
    /** Final content was posted; the session is forgotten at this instant (epoch millis). */
    val dismissAt: Long? = null,
    /** The posted face stops being true then (its `staleAt`, epoch millis), when its fallback isn't already up. */
    val staleAt: Long? = null,
    /** Set from a saved place: it counts down, and offers no trip. */
    val fromPlace: Boolean = false,
) {
    val picked: String get() = follow.picked

    /** The engine's follow; [trip] only for a trip with no location (the only kind written down). */
    fun liveFollow(trip: LiveTrip? = tripStartedAt?.let { LiveTrip(Instant.ofEpochMilli(it), located = false) }): LiveFollow =
        LiveFollow(
            picked = follow.picked,
            sailingId = follow.sailingId,
            boats = follow.boats.mapValues { (_, b) -> LiveBoat(Instant.ofEpochMilli(b.departure), b.floor?.let(Instant::ofEpochMilli)) },
            rolls =
                follow.rolls.mapNotNull { r ->
                    RollReason.entries.firstOrNull { it.wire == r.reason }?.let { LiveRoll(r.from, r.to, it) }
                },
            trip = trip,
        )

    /**
     * Keeps [f]'s sailing ids, floors and rolls. A `cannot` roll is a reading
     * of location: it is never written, and with it goes every roll after it.
     */
    fun with(f: LiveFollow): LiveSession {
        val kept = f.rolls.takeWhile { it.reason != RollReason.Cannot }
        val followed = if (kept.size == f.rolls.size) f.sailingId else f.rolls[kept.size].from
        return copy(
            follow =
                StoredFollow(
                    picked = f.picked,
                    sailingId = followed,
                    boats = f.boats.mapValues { (_, b) -> StoredBoat(b.scheduledDeparture.toEpochMilli(), b.floor?.toEpochMilli()) },
                    rolls = kept.map { StoredRoll(it.from, it.to, it.reason.wire) },
                ),
        )
    }
}

/** The countdown's session; tests use [InMemoryLiveSessionStore]. */
interface LiveSessionStore {
    suspend fun current(): LiveSession?

    suspend fun set(session: LiveSession?)
}

class InMemoryLiveSessionStore(
    private var session: LiveSession? = null,
) : LiveSessionStore {
    override suspend fun current(): LiveSession? = session

    override suspend fun set(session: LiveSession?) {
        this.session = session
    }
}

/** One JSON file; a write that fails (a full disk) keeps the session in memory. */
class FileLiveSessionStore(
    private val file: File,
) : LiveSessionStore {
    private val lock = Mutex()
    private var loaded = false
    private var session: LiveSession? = null

    override suspend fun current(): LiveSession? =
        lock.withLock {
            if (!loaded) {
                session = withContext(Dispatchers.IO) { read() }
                loaded = true
            }
            session
        }

    override suspend fun set(session: LiveSession?) {
        current()
        lock.withLock {
            if (session == this.session) return
            this.session = session
            withContext(Dispatchers.IO) {
                if (session ==
                    null
                ) {
                    file.delete()
                } else {
                    write(StoreJson.encodeToString(LiveSession.serializer(), session))
                }
            }
        }
    }

    private fun read(): LiveSession? =
        try {
            if (file.exists()) StoreJson.decodeFromString(LiveSession.serializer(), file.readText()) else null
        } catch (_: IOException) {
            null
        } catch (_: SerializationException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }

    private fun write(text: String) {
        try {
            file.parentFile?.mkdirs()
            val tmp = File(file.parentFile, file.name + ".tmp")
            tmp.writeText(text)
            if (!tmp.renameTo(file)) {
                file.writeText(text)
                tmp.delete()
            }
        } catch (_: IOException) {
            // A full disk: the countdown keeps going from memory.
        }
    }
}
