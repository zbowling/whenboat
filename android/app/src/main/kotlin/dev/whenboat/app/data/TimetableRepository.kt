// Offline-first sync against service/contracts/openapi.yaml:
//   bundled snapshot (installed when the cache has nothing older) →
//   manifest (If-None-Match) → terminal catalog when the version changes →
//   versioned day files for yesterday..today+13 inside feed coverage →
//   realtime only while the app is visible, never faster than pollSeconds.
// New files are written before the manifest that points at them, so a failed
// sync never leaves a manifest without its days. A day inside the coverage that
// answers 404 is a failed sync: the days that came are kept, and the next sync
// asks for it again. Day files and catalogs are stored per schedule version, so
// a failed sync never pairs a newer catalog with the older manifest and days
// either: the cache reads the manifest's own. A disk that can't be written
// (full, read-only) never crashes the app: the previous files stay in use, the
// sync reports Failed("storage"), and a bundle that can't be copied in is
// answered from memory.
package dev.whenboat.app.data

import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.Manifest
import dev.whenboat.core.model.TerminalCatalog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.IOException
import java.time.Clock

/** Days fetched ahead of today (with today: 14 service dates). */
const val DAYS_AHEAD = 13
const val MIN_REALTIME_POLL_SECONDS = 15L
private const val DEFAULT_REALTIME_POLL_SECONDS = 60L
private const val MILLIS_PER_SECOND = 1000L

/** A step's result: carry on with a value, or stop the sync with an outcome. */
private sealed interface Step<out T> {
    data class Go<T>(
        val value: T,
    ) : Step<T>

    data class Stop(
        val outcome: SyncOutcome,
    ) : Step<Nothing>
}

private data class FetchedManifest(
    val manifest: Manifest,
    /** Null when the service answered 304. */
    val body: String?,
    val etag: String?,
)

/**
 * Service dates to keep on hand: yesterday (trips past midnight) through today + [DAYS_AHEAD], inside coverage.
 * Flow: docs/flows/timetable-data.md#sync-the-timetable
 */
fun wantedDates(
    manifest: Manifest,
    today: String,
): List<String> {
    val coverage = manifest.schedule.coverage ?: return emptyList()
    return (-1..DAYS_AHEAD).map { addDays(today, it.toLong()) }.filter { it >= coverage.start && it < coverage.end }
}

/**
 * After coverage has ended nothing is wanted, but the last covered day is kept
 * so the engine can say "Timetable expired" (with the date it ended) instead
 * of "Coverage unknown". Empty otherwise.
 */
fun expiredKeep(
    manifest: Manifest,
    today: String,
): Set<String> {
    val coverage = manifest.schedule.coverage ?: return emptySet()
    return if (today >= coverage.end) setOf(addDays(coverage.end, -1)) else emptySet()
}

/** Reported when the cache can't be written. */
const val STORAGE_FAILURE = "storage"

class TimetableRepository(
    private val cache: TimetableCache,
    private val api: WhenBoatApi,
    private val clock: Clock,
    private val region: String,
    /** The snapshot shipped in the APK; null in tests that only exercise the network path. */
    private val bundle: BundledTimetable? = null,
    /** The monotonic clock (`AppGraph.elapsedMillis`), for the wait after a failed sync. */
    private val elapsedMillis: () -> Long = { 0L },
) : TimetableSource {
    // Empty until load(): nothing reads the disk on the thread that builds the repository (the main thread at launch).
    private val state = MutableStateFlow(TimetableSnapshot())
    override val snapshot: StateFlow<TimetableSnapshot> = state.asStateFlow()
    private val failed = MutableStateFlow<SyncFailure?>(null)
    override val failure: StateFlow<SyncFailure?> = failed.asStateFlow()
    private val lock = Mutex()

    /** Written under [lock]; [load]'s fast path reads it without. */
    @Volatile private var loaded = false

    override suspend fun load() {
        if (loaded) return
        lock.withLock { withContext(Dispatchers.IO) { loadLocked() } }
    }

    private fun loadLocked() {
        if (loaded) return
        state.value = cache.load()
        if (state.value.lastSyncError != null) failed.value = SyncFailure(1, atMillis = elapsedMillis())
        loaded = true
    }

    override fun retryWaitMillis(): Long? =
        failed.value?.let { (it.atMillis + it.waitSeconds * MILLIS_PER_SECOND - elapsedMillis()).coerceAtLeast(0) }

    override val held: Boolean get() = failed.value?.let { elapsedMillis() < it.heldUntilMillis } ?: false

    /** Flow: docs/flows/timetable-data.md#read-the-realtime-document */
    override fun realtimePollSeconds(): Long? {
        val m = state.value.manifest?.takeIf { it.realtimeLink != null } ?: return null
        return maxOf(m.realtime.pollSeconds?.toLong() ?: DEFAULT_REALTIME_POLL_SECONDS, MIN_REALTIME_POLL_SECONDS)
    }

    /**
     * Installs the bundled snapshot on first launch or when it is newer than the
     * cache, and otherwise copies over days of the same version the cache lacks.
     * True when anything changed. If the disk can't be written, the bundle is
     * answered from memory for this session and the files stay as they were.
     */
    suspend fun installBundled(): Boolean =
        lock.withLock {
            withContext(Dispatchers.IO) { installBundledLocked() }
        }

    /** Flow: docs/flows/timetable-data.md#start-from-the-bundled-copy */
    private fun installBundledLocked(): Boolean {
        loadLocked()
        val current = state.value
        val installed = cache.meta().bundleVersion
        var action = BundleAction.Keep
        var keep = emptySet<String>()
        val contents =
            bundle?.read { m ->
                action = bundleAction(current.manifest, m, installed)
                val today = localDate(clock.instant(), m.timeZone)
                keep = expiredKeep(m, today)
                val wanted = wantedDates(m, today).toSet() + keep
                // A missing or unreadable catalog of this version is copied back in too.
                val catalogMissing = current.catalog?.scheduleVersion != m.schedule.version
                when (action) {
                    BundleAction.Keep -> {
                        null
                    }

                    BundleAction.Install -> {
                        wanted
                    }

                    BundleAction.TopUp -> {
                        wanted.filterNot { cache.hasDay(m.schedule.version, it) }.toSet().takeIf {
                            it.isNotEmpty() ||
                                catalogMissing
                        }
                    }
                }
            } ?: return false
        return try {
            writeBundle(
                contents,
                action,
                replacedService = current.manifest != null && installed != current.manifest.schedule.version,
                keep,
            )
            state.value = cache.load()
            true
        } catch (_: IOException) {
            // A full or read-only disk: whatever made it to disk, else the bundle from memory; the next start tries again.
            val disk = cache.load()
            state.value = if (disk.hasData && action != BundleAction.Install) disk else contents.toSnapshot()
            true
        }
    }

    private fun writeBundle(
        contents: BundleContents,
        action: BundleAction,
        replacedService: Boolean,
        keep: Set<String>,
    ) {
        val version = contents.manifest.schedule.version
        val terminals = contents.terminalsJson
        if (terminals != null && (action == BundleAction.Install || state.value.catalog?.scheduleVersion != version)) {
            cache.putTerminals(version, terminals)
        }
        contents.days.forEach { (date, body) -> cache.putDay(version, date, body) }
        // Like a sync: days and catalog first, then the manifest that points at them. No ETag, so the next sync fetches it in full.
        if (action == BundleAction.Install) {
            cache.putManifest(contents.manifestJson, null)
            cache.recordBundle(version, replacedService = replacedService)
        }
        cache.prune(version, oldest = addDays(localDate(clock.instant(), contents.manifest.timeZone), -1), keep = keep)
    }

    /** Flow: docs/flows/timetable-data.md#sync-the-timetable */
    override suspend fun sync(): SyncOutcome =
        lock.withLock {
            withContext(Dispatchers.IO) {
                installBundledLocked()
                val outcome =
                    try {
                        runSync()
                    } catch (_: IOException) {
                        SyncOutcome.Failed(STORAGE_FAILURE)
                    }
                cache.recordSync(clock.instant(), (outcome as? SyncOutcome.Failed)?.reason)
                // Keep an in-memory bundle when nothing could be written at all.
                state.value =
                    cache.load().takeIf { it.hasData || !state.value.hasData } ?: state.value.copy(lastSyncError = STORAGE_FAILURE)
                failed.value =
                    (outcome as? SyncOutcome.Failed)?.let {
                        SyncFailure((failed.value?.inARow ?: 0) + 1, it.retryAfterSeconds, elapsedMillis())
                    }
                outcome
            }
        }

    private suspend fun runSync(): SyncOutcome {
        val fetched = fetchManifest()
        val catalog = (fetched as? Step.Go)?.let { fetchCatalog(it.value.manifest) }
        return when {
            fetched is Step.Stop -> fetched.outcome
            catalog is Step.Stop -> catalog.outcome
            else -> fetchDaysAndCommit((fetched as Step.Go).value, catalogChanged = (catalog as Step.Go).value)
        }
    }

    private suspend fun fetchDaysAndCommit(
        fetched: FetchedManifest,
        catalogChanged: Boolean,
    ): SyncOutcome {
        val manifest = fetched.manifest
        val (daysChanged, failure) = fetchDays(manifest)
        val today = localDate(clock.instant(), manifest.timeZone)
        // Commit the manifest once its catalog and today's file (or nothing at all is covered) are on disk.
        val usable =
            cache.hasTerminals(manifest.schedule.version) &&
                (cache.hasDay(manifest.schedule.version, today) || wantedDates(manifest, today).none { it >= today })
        if (usable) {
            if (fetched.body != null) cache.putManifest(fetched.body, fetched.etag)
            cache.prune(manifest.schedule.version, oldest = addDays(today, -1), keep = expiredKeep(manifest, today))
        }
        return when {
            failure != null -> failure
            fetched.body != null || catalogChanged || daysChanged -> SyncOutcome.Updated
            else -> SyncOutcome.Unchanged
        }
    }

    private suspend fun fetchManifest(): Step<FetchedManifest> {
        val cached = state.value.manifest
        val etag = cache.etag("manifest").takeIf { cached != null }
        return when (val r = api.get("/v1/regions/$region/manifest", etag)) {
            is Fetch.Ok -> {
                runCatching { WireJson.decodeFromString(Manifest.serializer(), r.body) }
                    .map { Step.Go(FetchedManifest(it, r.body, r.etag)) }
                    .getOrElse { Step.Stop(SyncOutcome.Failed("bad manifest")) }
            }

            Fetch.NotModified -> {
                cached?.let { Step.Go(FetchedManifest(it, null, null)) } ?: Step.Stop(SyncOutcome.Failed("no manifest"))
            }

            is Fetch.NotFound -> {
                Step.Stop(SyncOutcome.Failed("region not found"))
            }

            is Fetch.Failed -> {
                Step.Stop(SyncOutcome.Failed(r.reason, r.retryAfterSeconds))
            }
        }
    }

    /** The terminal catalog for the manifest's schedule version. Go(true) when it was replaced. */
    private suspend fun fetchCatalog(manifest: Manifest): Step<Boolean> {
        val current = state.value.catalog
        if (current != null && current.scheduleVersion == manifest.schedule.version) return Step.Go(false)
        return when (val r = api.get(manifest.links.terminals, null)) {
            is Fetch.Ok -> {
                val catalog = runCatching { WireJson.decodeFromString(TerminalCatalog.serializer(), r.body) }.getOrNull()
                when {
                    catalog == null -> Step.Stop(SyncOutcome.Failed("bad terminals"))

                    catalog.region != manifest.region -> Step.Stop(SyncOutcome.Failed("terminals for another region"))

                    // Published between the two requests: the next sync gets a matching pair.
                    catalog.scheduleVersion != manifest.schedule.version -> Step.Stop(SyncOutcome.Failed("terminals for another version"))

                    // Stored under its version; it's read only once that version's manifest is committed.
                    else -> Step.Go(true).also { cache.putTerminals(catalog.scheduleVersion, r.body) }
                }
            }

            Fetch.NotModified -> {
                Step.Go(false)
            }

            is Fetch.NotFound -> {
                Step.Stop(SyncOutcome.Failed("terminals not found"))
            }

            is Fetch.Failed -> {
                Step.Stop(SyncOutcome.Failed(r.reason, r.retryAfterSeconds))
            }
        }
    }

    /** Whether a day file is the one asked for and every stop's times parse: the board relies on both. */
    private fun readable(
        body: String,
        date: String,
        version: String,
    ): Boolean =
        runCatching {
            val file = WireJson.decodeFromString(DayFile.serializer(), body)
            file.trips.forEach { trip -> trip.stops.forEach { listOfNotNull(it.arrival, it.departure).forEach(::parseInstant) } }
            file.date == date && file.schedule.version == version
        }.getOrDefault(false)

    /** Downloads missing versioned day files in order. Returns (anything new, the failure). */
    private suspend fun fetchDays(manifest: Manifest): Pair<Boolean, SyncOutcome.Failed?> {
        val version = manifest.schedule.version
        val today = localDate(clock.instant(), manifest.timeZone)
        val pending = ArrayDeque((wantedDates(manifest, today) + expiredKeep(manifest, today)).filterNot { cache.hasDay(version, it) })
        var changed = false
        var failure: SyncOutcome.Failed? = null
        var done = false
        while (!done && pending.isNotEmpty()) {
            val date = pending.removeFirst()
            when (val r = api.get(manifest.links.day.replace("{date}", date), null)) {
                is Fetch.Ok -> {
                    if (readable(r.body, date, version)) {
                        cache.putDay(version, date, r.body)
                        changed = true
                    } else {
                        failure = SyncOutcome.Failed("day unreadable")
                        done = date >= today
                    }
                }

                Fetch.NotModified -> {
                    Unit
                }

                // The coverage promised this day, so its file is missing, never "no boats". The days in use are one run
                // around today, so nothing after a gap is asked for, and without yesterday's the run starts today.
                is Fetch.NotFound -> {
                    failure = SyncOutcome.Failed("day not found")
                    done = date >= today
                }

                is Fetch.Failed -> {
                    failure = SyncOutcome.Failed(r.reason, r.retryAfterSeconds)
                    done = true
                }
            }
        }
        return changed to failure
    }

    /**
     * Holds the lock for the whole poll, like a sync, so a Reset either waits
     * for it or comes first (and then there is no manifest to poll for): the
     * old realtime document never lands in a freshly reset cache.
     * Flow: docs/flows/timetable-data.md#read-the-realtime-document
     */
    override suspend fun refreshRealtime(): Boolean =
        lock.withLock {
            withContext(Dispatchers.IO) {
                loadLocked()
                val link = state.value.manifest?.realtimeLink ?: return@withContext false
                val r = api.get(link, cache.etag("realtime").takeIf { state.value.realtime != null })
                val stored = r is Fetch.Ok && runCatching { cache.putRealtime(r.body, r.etag) }.isSuccess
                if (stored) state.value = cache.load()
                stored
            }
        }

    /** Settings → Reset. Waits for a running sync, install or realtime poll, so they never interleave on disk. */
    override suspend fun clear() {
        lock.withLock {
            withContext(Dispatchers.IO) {
                cache.clear()
                state.value = TimetableSnapshot()
                failed.value = null
                loaded = true
            }
        }
    }
}
