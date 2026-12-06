// Offline-first sync against service/contracts/openapi.yaml:
//   bundled snapshot (installed when the cache has nothing older) →
//   manifest (If-None-Match) → terminal catalog when the version changes →
//   versioned day files for yesterday..today+13 inside feed coverage →
//   realtime only while the app is visible, never faster than pollSeconds.
// New files are written before the manifest that points at them, so a failed
// sync never leaves a manifest without its days.
package dev.whenboat.app.data

import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.model.Manifest
import dev.whenboat.core.model.TerminalCatalog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.time.Clock

/** Days fetched ahead of today (with today: 14 service dates). */
const val DAYS_AHEAD = 13
const val MIN_REALTIME_POLL_SECONDS = 30L
private const val DEFAULT_REALTIME_POLL_SECONDS = 60L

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

/** Service dates to keep on hand: yesterday (trips past midnight) through today + [DAYS_AHEAD], inside coverage. */
fun wantedDates(
    manifest: Manifest,
    today: String,
): List<String> {
    val coverage = manifest.schedule.coverage ?: return emptyList()
    return (-1..DAYS_AHEAD).map { addDays(today, it.toLong()) }.filter { it >= coverage.start && it < coverage.end }
}

class TimetableRepository(
    private val cache: TimetableCache,
    private val api: WhenBoatApi,
    private val clock: Clock,
    private val region: String,
    /** The snapshot shipped in the APK; null in tests that only exercise the network path. */
    private val bundle: BundledTimetable? = null,
) : TimetableSource {
    private val state = MutableStateFlow(cache.load())
    override val snapshot: StateFlow<TimetableSnapshot> = state.asStateFlow()
    private val lock = Mutex()

    override fun realtimePollSeconds(): Long? {
        val m = state.value.manifest?.takeIf { it.realtime.supported } ?: return null
        return maxOf(m.realtime.pollSeconds?.toLong() ?: DEFAULT_REALTIME_POLL_SECONDS, MIN_REALTIME_POLL_SECONDS)
    }

    /**
     * Installs the bundled snapshot on first launch or when it is newer than the
     * cache, and otherwise copies over days of the same version the cache lacks.
     * True when anything was written.
     */
    suspend fun installBundled(): Boolean =
        lock.withLock {
            withContext(Dispatchers.IO) {
                installBundledLocked().also { if (it) state.value = cache.load() }
            }
        }

    private fun installBundledLocked(): Boolean {
        val bundled = bundle ?: return false
        val current = state.value
        var action = BundleAction.Keep
        val contents =
            bundled.read { m ->
                action = bundleAction(current.manifest, m)
                val wanted = wantedDates(m, localDate(clock.instant(), m.timeZone))
                when (action) {
                    BundleAction.Keep -> null
                    BundleAction.Install -> wanted.toSet()
                    BundleAction.TopUp -> wanted.filterNot { cache.hasDay(m.schedule.version, it) }.toSet().ifEmpty { null }
                }
            } ?: return false
        val version = contents.manifest.schedule.version
        val terminals = contents.terminalsJson
        if (terminals != null && (action == BundleAction.Install || current.catalog?.scheduleVersion != version)) {
            cache.putTerminals(terminals, null)
        }
        contents.days.forEach { (date, body) -> cache.putDay(version, date, body) }
        if (action == BundleAction.Install) {
            // Like a sync: days and catalog first, then the manifest that points at them. No ETag, so the next sync fetches it in full.
            cache.putManifest(contents.manifestJson, null)
            cache.prune(version, oldest = addDays(localDate(clock.instant(), contents.manifest.timeZone), -1))
        }
        return true
    }

    override suspend fun sync(): SyncOutcome =
        lock.withLock {
            withContext(Dispatchers.IO) {
                if (installBundledLocked()) state.value = cache.load()
                val outcome = runSync()
                cache.recordSync(clock.instant(), (outcome as? SyncOutcome.Failed)?.reason)
                state.value = cache.load()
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
        // Commit the manifest once today's file (or nothing at all is covered) is on disk.
        val usable = cache.hasDay(manifest.schedule.version, today) || wantedDates(manifest, today).none { it >= today }
        if (usable) {
            if (fetched.body != null) cache.putManifest(fetched.body, fetched.etag)
            cache.prune(manifest.schedule.version, oldest = addDays(today, -1))
        }
        return when {
            failure != null -> SyncOutcome.Failed(failure)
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
                Step.Stop(SyncOutcome.Failed(r.reason))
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
                    else -> Step.Go(true).also { cache.putTerminals(r.body, r.etag) }
                }
            }

            Fetch.NotModified -> {
                Step.Go(false)
            }

            is Fetch.NotFound -> {
                Step.Stop(SyncOutcome.Failed("terminals not found"))
            }

            is Fetch.Failed -> {
                Step.Stop(SyncOutcome.Failed(r.reason))
            }
        }
    }

    /** Downloads missing versioned day files in order. Returns (anything new, failure reason). */
    private suspend fun fetchDays(manifest: Manifest): Pair<Boolean, String?> {
        val version = manifest.schedule.version
        val pending = ArrayDeque(wantedDates(manifest, localDate(clock.instant(), manifest.timeZone)).filterNot { cache.hasDay(version, it) })
        var changed = false
        var failure: String? = null
        var done = false
        while (!done && pending.isNotEmpty()) {
            val date = pending.removeFirst()
            when (val r = api.get(manifest.links.day.replace("{date}", date), null)) {
                is Fetch.Ok -> {
                    cache.putDay(version, date, r.body)
                    changed = true
                }

                Fetch.NotModified -> {
                    Unit
                }

                is Fetch.NotFound -> {
                    done = true
                }

                // not_covered: coverage ended earlier than advertised
                is Fetch.Failed -> {
                    failure = r.reason
                    done = true
                }
            }
        }
        return changed to failure
    }

    override suspend fun refreshRealtime(): Boolean =
        withContext(Dispatchers.IO) {
            val m = state.value.manifest?.takeIf { it.realtime.supported } ?: return@withContext false
            val r = api.get(m.links.realtime, cache.etag("realtime").takeIf { state.value.realtime != null })
            if (r is Fetch.Ok) {
                cache.putRealtime(r.body, r.etag)
                state.value = cache.load()
            }
            r is Fetch.Ok
        }

    override fun clear() {
        cache.clear()
        state.value = TimetableSnapshot()
    }
}
