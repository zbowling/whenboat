package dev.whenboat.app

import dev.whenboat.app.data.ADVISORY_MIN_GAP
import dev.whenboat.app.data.AdvisoryRepository
import dev.whenboat.app.data.AdvisoryState
import dev.whenboat.app.data.CachedAlerts
import dev.whenboat.app.data.DISMISSED_MAX
import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.tileUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.AdvisoryGlyph
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.MutableClock
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.Manifest
import dev.whenboat.core.model.TelemetryBatch
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonArray
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Advisory banners: fetching and caching GET /alerts, dismissals, and the banner beside (never inside) the answer. */
class AdvisoryTest {
    @get:Rule val tmp = TemporaryFolder()

    private val clock = MutableClock(parseInstant("2026-12-07T16:48:00-08:00"))

    /** The demo's commute pair (SF → Seaplane, route FX), a route-scoped NO_SERVICE item and a region-wide one. */
    private val alertsJson =
        """
        [{"id":"wb-fx-out","source":"whenboat","header":"The 5:20 boat is out of service tonight.",
          "description":"Use the 6:05.","url":"https://sanfranciscobayferry.com","effect":"NO_SERVICE",
          "activePeriods":[{"start":"2026-12-07T15:00:00-08:00","end":"2026-12-07T21:00:00-08:00"}],
          "routes":["FX"],"terminals":[],"updatedAt":"2026-12-07T14:55:00-08:00"},
         {"id":"wb-holiday-week","source":"whenboat","header":"Holiday schedules start Dec 24.","description":null,"url":null,
          "effect":"OTHER_EFFECT","activePeriods":[{"start":"2026-12-01T00:00:00-08:00","end":"2027-01-02T00:00:00-08:00"}],
          "routes":[],"terminals":[],"updatedAt":"2026-11-30T16:45:00-08:00"},
         {"id":"wb-shuttle","source":"whenboat","header":"Shuttle only.","description":null,"url":null,"effect":"NO_SERVICE",
          "activePeriods":[],"routes":["77075"],"terminals":[]}]
        """.trimIndent()

    private fun doc(region: String = "sfbay") = """{"apiVersion":1,"region":"$region","observedAt":null,"alerts":$alertsJson}"""

    private class FakeApi : WhenBoatApi {
        val requests = mutableListOf<Pair<String, String?>>()
        var next: Fetch = Fetch.Failed("offline")

        override suspend fun get(
            path: String,
            etag: String?,
        ): Fetch {
            requests += path to etag
            return next
        }

        override suspend fun postTelemetry(batch: TelemetryBatch) = true
    }

    private fun repo(
        scope: CoroutineScope,
        api: FakeApi,
        manifest: Manifest? = null,
    ) = AdvisoryRepository(AdvisoryRepository.store(tmp.root.resolve("advisories.json"), scope), api, clock, "sfbay") { manifest }

    @Test
    fun aValidListIsCachedWithItsEtagAndConfirmedNow() =
        runTest {
            val api = FakeApi()
            val r = repo(backgroundScope, api)
            api.next = Fetch.Ok(doc(), "\"a1\"")
            assertTrue(r.refresh())
            val cached = r.current().list("sfbay")!!
            assertEquals(3, cached.alerts.size)
            assertEquals("\"a1\"", cached.etag)
            assertEquals(clock.instant(), r.current().fetchedAt("sfbay"))
            // The region's own path when the manifest predates links.alerts, with no ETag the first time.
            assertEquals("/v1/regions/sfbay/alerts" to null, api.requests.single())

            // 304: the same list, confirmed again now, asked for with its ETag.
            clock.set(clock.instant().plus(Duration.ofMinutes(5)))
            api.next = Fetch.NotModified
            assertTrue(r.refresh(force = true))
            assertEquals("\"a1\"", api.requests.last().second)
            assertEquals(clock.instant(), r.current().fetchedAt("sfbay"))
            assertEquals(
                3,
                r
                    .current()
                    .list("sfbay")!!
                    .alerts.size,
            )
        }

    /** docs/domain/suspensions.md: the boats to mark come with the list, and count as long as its banners do. */
    @Test
    fun suspendedBoatsComeWithTheListAndLapseWithIt() =
        runTest {
            val api = FakeApi()
            val r = repo(backgroundScope, api)
            val off = """[{"route":"SEA","service":"ferry","start":null,"until":"2026-12-31T00:00:00-08:00","state":"suspended"}]"""
            api.next = Fetch.Ok(doc().dropLast(1) + ""","suspensions":$off}""", "\"a1\"")
            r.refresh()
            val boats = r.current().suspended("sfbay")!!
            assertEquals("SEA", boats.at(clock.instant()).single().route)
            assertEquals(emptyList(), boats.at(clock.instant().plus(Duration.ofHours(48))))
            assertNull(r.current().suspended("nyc"))
        }

    /** A list saved before the app read `suspensions` is asked for whole: a 304 would never bring them. */
    @Test
    fun aListSavedWithoutSuspendedBoatsIsAskedForWhole() =
        runTest {
            val api = FakeApi()
            val file = tmp.root.resolve("advisories.json")
            file.writeText("""{"lists":{"sfbay":{"alerts":[],"etag":"\"old\"","fetchedAt":${clock.instant().toEpochMilli()}}}}""")
            repo(backgroundScope, api).refresh()
            assertNull(api.requests.single().second)
        }

    @Test
    fun failuresAndInvalidDocumentsLeaveTheCacheUntouched() =
        runTest {
            val api = FakeApi()
            val r = repo(backgroundScope, api)
            api.next = Fetch.Ok(doc(), "\"a1\"")
            r.refresh()
            val before = r.current()
            for (bad in listOf(
                Fetch.Failed("offline"),
                Fetch.Failed("HTTP 503"),
                Fetch.NotFound(""),
                Fetch.Ok(doc(region = "nyc"), "\"x\""),
                Fetch.Ok("""{"region":"sfbay","alerts":{}}""", "\"x\""),
                Fetch.Ok("""[]""", "\"x\""),
                Fetch.Ok("not json", "\"x\""),
            )) {
                clock.set(clock.instant().plus(Duration.ofMinutes(1)))
                api.next = bad
                assertFalse(r.refresh(force = true), "$bad")
                assertEquals(before, r.current(), "$bad")
            }
        }

    @Test
    fun visibleFetchesWaitAMinuteBetweenTriesAndFollowTheManifestLink() =
        runTest {
            val api = FakeApi()
            val manifest =
                WireJson.decodeFromString(
                    Manifest.serializer(),
                    Synthetic.manifest("v1").replace(""""realtime":"/v1/regions/sfbay/realtime"""", """"realtime":"/rt","alerts":"/a""""),
                )
            val r = repo(backgroundScope, api, manifest)
            r.refresh()
            r.refresh()
            assertEquals(1, api.requests.size)
            clock.set(clock.instant().plus(ADVISORY_MIN_GAP))
            r.refresh()
            assertEquals(listOf("/a", "/a"), api.requests.map { it.first })
        }

    @Test
    fun dismissalsStayOnTheDeviceAtMostFiftyAndArePrunedAfterA200() =
        runTest {
            val api = FakeApi()
            val r = repo(backgroundScope, api)
            r.dismiss("sfbay|whenboat|wb-holiday-week|00000000")
            r.dismiss("sfbay|whenboat|wb-gone|00000000")
            r.dismiss("nyc|whenboat|wb-elsewhere|00000000")
            api.next = Fetch.Ok(doc(), "\"a1\"")
            r.refresh()
            // wb-gone is no longer served; another region's key is left alone.
            assertEquals(listOf("sfbay|whenboat|wb-holiday-week|00000000", "nyc|whenboat|wb-elsewhere|00000000"), r.current().dismissed)
            // Nothing about dismissals is ever requested.
            assertTrue(api.requests.all { it.first == "/v1/regions/sfbay/alerts" })
            repeat(DISMISSED_MAX + 5) { r.dismiss("sfbay|whenboat|wb-$it|00000000") }
            val keys = r.current().dismissed
            assertEquals(DISMISSED_MAX, keys.size)
            assertEquals("sfbay|whenboat|wb-${DISMISSED_MAX + 4}|00000000", keys.last())
            r.clear()
            assertEquals(AdvisoryState(), r.current())
        }

    // ---- The banner beside the answer ------------------------------------------------

    private val alerts: JsonArray = WireJson.parseToJsonElement(alertsJson).jsonArray

    private fun cached(fetchedAt: java.time.Instant = clock.instant()) =
        AdvisoryState(lists = mapOf("sfbay" to CachedAlerts(alerts, "\"a1\"", fetchedAt.toEpochMilli())))

    private fun inputs(advisories: AdvisoryState) =
        UiInputs(Demo.snapshot(), Demo.settings, emptyList(), Demo.now, "America/Los_Angeles", ClockFormat.H12, advisories = advisories)

    @Test
    fun oneBannerAboveAnAnswerItNeverChanges() {
        val without = mainUiState(inputs(AdvisoryState()), null)
        val with = mainUiState(inputs(cached()), null)
        // A NO_SERVICE advisory on the very route: the rider still sees "Leave here in 12 min", with the banner above it.
        assertEquals(without.answer, with.answer)
        assertEquals(without.rows, with.rows)
        assertEquals(without.notices, with.notices)
        assertNull(without.advisory)
        val banner = assertNotNull(with.advisory)
        assertEquals("wb-fx-out", banner.banner.id)
        assertEquals(AdvisoryGlyph.NoService, banner.banner.glyph)
        assertEquals("The 5:20 boat is out of service tonight.", banner.banner.header)
        assertEquals("https://sanfranciscobayferry.com", banner.banner.url)
        assertEquals("WhenBoat advisory · updated 2:55 PM", banner.banner.attribution)
        assertEquals("1 other notice", banner.moreLabel)
        assertEquals(listOf("wb-fx-out", "wb-holiday-week"), banner.list.map { it.id })
        assertEquals("San Francisco → Alameda Seaplane", banner.route)
        assertEquals("San Francisco to Alameda Seaplane", banner.routeSpoken)
        // The countdown still drives the next redraw; the banner adds its own instants (here 9 PM, later).
        assertEquals(without.nextChange, with.nextChange)
    }

    /** The list's route line is heard in the app's language: the engine's `route.spoken`, never an English `to`. */
    @Test
    fun theRouteIsHeardInTheAppsLanguage() {
        val heard = { lang: String -> mainUiState(inputs(cached()).copy(lang = lang), null).advisory!!.routeSpoken }
        assertEquals("San Francisco a Alameda Seaplane", heard("es"))
        assertEquals("San Francisco 到 Alameda Seaplane", heard("zh-Hant"))
        assertEquals("San Francisco đến Alameda Seaplane", heard("vi"))
        assertEquals("San Francisco papuntang Alameda Seaplane", heard("tl"))
    }

    @Test
    fun theTimetableGetsTheSameBannerAndGlanceSurfacesNever() {
        val t = timetableUiState(inputs(cached()), "sf-ferry-building", "alameda-seaplane", null)
        assertEquals("wb-fx-out", t.advisory?.banner?.id)
        // Widgets and the tile have no banner, and their text doesn't change.
        assertEquals(widgetUiState(inputs(AdvisoryState())), widgetUiState(inputs(cached())))
        assertEquals(tileUiState(inputs(AdvisoryState())), tileUiState(inputs(cached())))
    }

    @Test
    fun dismissedOldOrUnconfirmedListsShowNothing() {
        val key = mainUiState(inputs(cached()), null).advisory!!.banner.dismissKey
        val dismissed = cached().dismissing(key)
        assertEquals("wb-holiday-week", mainUiState(inputs(dismissed), null).advisory?.banner?.id)
        assertNull(
            mainUiState(
                inputs(cached().dismissing(key).dismissing(mainUiState(inputs(dismissed), null).advisory!!.banner.dismissKey)),
                null,
            ).advisory,
        )
        // A list nobody has confirmed for 48 hours isn't shown at all.
        assertNull(mainUiState(inputs(cached(fetchedAt = Demo.now.minus(Duration.ofHours(48)))), null).advisory)
        assertNull(mainUiState(inputs(AdvisoryState(lists = mapOf("sfbay" to CachedAlerts(alerts)))), null).advisory)
    }

    @Test
    fun theBannerRedrawsWhenAnAdvisoryEndsEvenWithNothingElseChanging() {
        // 9:45 PM, after the last boat has arrived: the answer's next change is midnight, but this advisory ends at 11 PM.
        val late = parseInstant("2026-12-07T21:45:00-08:00")
        val ending =
            WireJson
                .parseToJsonElement(
                    """[{"id":"wb-late","source":"whenboat","header":"Late notice.","description":null,"url":null,"effect":null,
                    "activePeriods":[{"start":"2026-12-07T20:00:00-08:00","end":"2026-12-07T23:00:00-08:00"}],
                    "routes":[],"terminals":[]}]""",
                ).jsonArray
        val adv = AdvisoryState(lists = mapOf("sfbay" to CachedAlerts(ending, null, late.toEpochMilli())))
        val s =
            mainUiState(
                UiInputs(Demo.snapshot(), Demo.settings, emptyList(), late, "America/Los_Angeles", ClockFormat.H12, advisories = adv),
                null,
            )
        assertEquals("No more boats today", s.answer!!.text.headline)
        assertEquals("wb-late", s.advisory?.banner?.id)
        assertEquals("WhenBoat advisory", s.advisory?.banner?.attribution)
        assertEquals(parseInstant("2026-12-07T23:00:00-08:00"), s.nextChange)
    }
}
