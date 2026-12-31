package dev.whenboat.app

import android.app.Application
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.core.content.FileProvider
import androidx.core.graphics.createBitmap
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselTrip
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.ui.LiveBoatsScreen
import dev.whenboat.app.ui.SoughtBoat
import dev.whenboat.app.ui.share.BoatPicture
import dev.whenboat.app.ui.share.ShareBoatContent
import dev.whenboat.app.ui.share.savePicture
import dev.whenboat.app.ui.share.shareable
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.BoatLink
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ShareCard
import dev.whenboat.core.engine.boatLabel
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Sharing a boat, and opening a shared one (docs/flows/share-a-boat.md). */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w400dp-h1000dp-mdpi")
class ShareBoatTest {
    @get:Rule val compose = createComposeRule()

    private val app: Application = ApplicationProvider.getApplicationContext()
    private val at = "2026-12-20T16:29:00-08:00"
    private val now = parseInstant(at).toEpochMilli()
    private val trip =
        VesselTrip("OA", "Oakland & Alameda", to = "oakland", nextStop = "oakland", nextStopScheduled = "2026-12-20T16:45:00-08:00")
    private val argo =
        Vessel(id = "a", name = "MV Argo", lat = 37.8, lon = -122.3, state = "underway", trip = trip, observedAt = at)
    private val names: (String?) -> String? = { if (it == "oakland") "Oakland" else null }

    /** The rest of what can be shared: service/fixtures/live-map/rows.json ([LiveRowsTest]). */
    @Test
    fun noArrivalIsOfferedAtAStopWithNoName() {
        assertNull(shareable(argo.copy(trip = trip.copy(nextStop = "elsewhere")), names, now).arrival)
    }

    @Test
    fun noArrivalIsOfferedWhoseTimeCantBeRead() {
        assertNull(shareable(argo.copy(trip = trip.copy(nextStopScheduled = "soon")), names, now).arrival)
    }

    /** The sheet can stay open past the arrival it offers. */
    @Test
    fun anArrivalThatPassesIsNoLongerOffered() {
        var time = now
        val boat = shareable(argo, names, now)
        compose.setContent {
            WhenBoatTheme { ShareBoatContent(boat, "America/Los_Angeles", ClockFormat.H12, reduceMotion = true, { time }) { null } }
        }
        pictureIsShown("Due in Oakland, 4:45 PM, MV Argo · Sun Dec 20")
        time += 16 * 60_000
        compose.mainClock.advanceTimeBy(1_100)
        compose.onNodeWithText("When I’ll arrive").assertDoesNotExist()
        pictureIsShown("Look who’s out on the Bay, MV Argo, Sun Dec 20 · 4:29 PM")
    }

    /** Another app may read the first picture after the second is made. */
    @Test
    fun aNewPictureLeavesTheEarlierOneAlone() =
        runBlocking {
            val (wide, tall) = listOf(20 to 10, 10 to 20).map { (w, h) -> createBitmap(w, h) }
            val first = savePicture(app, "Argo", wide)
            savePicture(app, "Argo", tall)
            assertEquals(
                20,
                app.contentResolver
                    .openInputStream(first)
                    .use { BitmapFactory.decodeStream(it) }
                    .width,
            )
            repeat(10) { savePicture(app, "Argo", tall) }
            assertEquals(8, File(app.cacheDir, "shared").listFiles()!!.size)
        }

    private var doc =
        VesselsDoc("live", at, vessels = listOf(argo), terminals = listOf(LiveTerminal("oakland", "Oakland", 37.795, -122.28)))

    private fun live(
        link: BoatLink? = null,
        sought: SoughtBoat? = null,
    ) {
        compose.setContent {
            WhenBoatTheme {
                LiveBoatsScreen(
                    { doc },
                    { null },
                    "America/Los_Angeles",
                    ClockFormat.H12,
                    { now },
                    null,
                    {},
                    reduceMotion = true,
                    sought = sought,
                    link = link,
                )
            }
        }
        compose.waitForIdle()
    }

    private fun pictureIsShown(description: String) =
        compose.waitUntil(10_000) { runCatching { compose.onNodeWithContentDescription(description).assertExists() }.isSuccess }

    /** Its folders are looked up once per process, and each test has its own. */
    @Before
    fun forgetFolders() {
        val folders = FileProvider::class.java.getDeclaredField("sCache").apply { isAccessible = true }
        (folders.get(null) as MutableMap<*, *>).clear()
    }

    /** The picked boat's `Share`, its picture, and what another app is handed. */
    @Test
    fun thePickedBoatIsHandedOverWithItsPictureAndLink() {
        live()
        compose.onNodeWithContentDescription("Share").assertDoesNotExist()
        compose.onNodeWithText("MV Argo").performClick()
        compose.onNodeWithContentDescription("Share").performScrollTo().performClick()
        compose.onNodeWithText("When I’ll arrive").assertIsSelected()
        pictureIsShown("Due in Oakland, 4:45 PM, MV Argo · Sun Dec 20")
        compose.onNodeWithText("Copy link").performScrollTo()
        compose
            .onNodeWithText("Share")
            .assertIsEnabled()
            .performClick()
        val chooser = assertNotNull(shadowOf(app).nextStartedActivity)
        assertEquals(Intent.ACTION_CHOOSER, chooser.action)
        val sent = assertNotNull(chooser.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java))
        assertEquals("image/jpeg", sent.type)
        assertEquals("Due in Oakland at 4:45 PM", sent.getStringExtra(Intent.EXTRA_SUBJECT))
        assertTrue(sent.getStringExtra(Intent.EXTRA_TEXT)!!.endsWith(" https://whenboat.app/boat/argo?to=oakland&due=2026-12-20T1645"))
        assertTrue(sent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        val uri = assertNotNull(sent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java))
        val picture = app.contentResolver.openInputStream(uri).use { BitmapFactory.decodeStream(it) }
        assertEquals(BoatPicture.WIDTH to BoatPicture.HEIGHT, picture.width to picture.height)
    }

    /** The next report has the boat docked, under another heading, and then no boat at all. */
    @Test
    fun theSheetStaysOpenThroughANewReport() {
        live()
        compose.onNodeWithText("MV Argo").performClick()
        compose.onNodeWithContentDescription("Share").performScrollTo().performClick()
        compose.onNodeWithText("I’m due in Oakland at 4:45 PM on the MV Argo. See where it is now:").performTextReplacement("On my way!")
        for (boats in listOf(listOf(argo.copy(trip = null, state = "docked", at = "oakland")), emptyList())) {
            doc = doc.copy(vessels = boats)
            compose.mainClock.advanceTimeBy(16_000)
            compose.waitForIdle()
            compose.onNodeWithText("On my way!").assertExists()
        }
    }

    /** The rider's own caption stays when what's shared changes, and is copied with the link. */
    @Test
    fun theCaptionIsTheRidersToWrite() {
        val boat = shareable(argo, names, now)
        compose.setContent {
            WhenBoatTheme { ShareBoatContent(boat, "America/Los_Angeles", ClockFormat.H12, reduceMotion = true, { now }) { null } }
        }
        compose.onNodeWithText("I’m due in Oakland at 4:45 PM on the MV Argo. See where it is now:").performTextReplacement("On my way!")
        compose.onNodeWithText("Where it is").performScrollTo().performClick()
        compose.onNodeWithText("On my way!").assertExists()
        compose.onNodeWithText("Copy caption").performScrollTo().performClick()
        compose.onNodeWithText("Caption copied.").assertExists()
        val clip = app.getSystemService(ClipboardManager::class.java).primaryClip!!
        assertEquals("On my way! https://whenboat.app/boat/argo", clip.getItemAt(0).text.toString())
    }

    @Test
    fun theLinkIsCopied() {
        val boat = shareable(argo, names, now)
        compose.setContent {
            WhenBoatTheme { ShareBoatContent(boat, "America/Los_Angeles", ClockFormat.H12, reduceMotion = true, { now }) { null } }
        }
        compose.onNodeWithText("Where it is").performClick()
        pictureIsShown("Look who’s out on the Bay, MV Argo, Sun Dec 20 · 4:29 PM")
        compose.onNodeWithText("Copy link").performScrollTo().performClick()
        compose.onNodeWithText("Link copied.").assertExists()
        val clip = app.getSystemService(ClipboardManager::class.java).primaryClip!!
        assertEquals("https://whenboat.app/boat/argo", clip.getItemAt(0).text)
    }

    /** A scene that can't be drawn leaves the portrait. */
    @Test
    @Config(qualifiers = "w400dp-h800dp-xhdpi")
    fun theSheetWithoutAScene() {
        val boat = shareable(argo, names, now)
        compose.setContent {
            WhenBoatTheme {
                ShareBoatContent(
                    boat,
                    "America/Los_Angeles",
                    ClockFormat.H12,
                    reduceMotion = true,
                    { now },
                ) { error("No OpenGL") }
            }
        }
        pictureIsShown("Due in Oakland, 4:45 PM, MV Argo · Sun Dec 20")
        compose.onRoot().captureRoboImage("src/test/screenshots/share_boat_sheet.png")
    }

    /** The words are navy on light water and pale on dark. */
    @Test
    fun theWordsStandOutFromTheWater() {
        val card = ShareCard("Due in", "4:45", "PM", "MV Argo", subject = "", text = "", url = "")

        /** Whether it has pale words, and whether it has dark ones. */
        fun words(water: Int): Pair<Boolean, Boolean> {
            val scene = createBitmap(BoatPicture.WIDTH, BoatPicture.HEIGHT).apply { eraseColor(water) }
            val picture = BoatPicture.paint(app, card, "Argo", scene)
            val row = (0 until BoatPicture.WIDTH).map { Color.luminance(picture.getPixel(it, BoatPicture.HEIGHT - 200)) }
            return (row.max() > 0.8f) to (row.min() < 0.05f)
        }
        assertEquals(true to true, words(Color.rgb(6, 14, 28)))
        assertEquals(false to true, words(Color.rgb(80, 170, 215)))
    }

    /** The link's own spelling finds the report's, and the trip is said to be over once it is. */
    @Test
    fun aSharedLinkPicksItsBoatAndSaysWhatBecameOfTheTrip() {
        live(BoatLink("argo", "oakland", "2026-12-20T1600"), SoughtBoat(boatLabel("Argo", null, null), now, slug = "argo"))
        compose.onNodeWithText("Was due in Oakland at 4:00 PM").assertExists()
        compose.onNodeWithContentDescription("Unselect boat").assertExists()
    }
}
