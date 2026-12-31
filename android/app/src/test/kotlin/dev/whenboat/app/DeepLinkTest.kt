package dev.whenboat.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.DeepLink
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class DeepLinkTest {
    @Test
    fun boardLinks() {
        assertEquals(
            DeepLink.Board("sf-ferry-building", "alameda-seaplane"),
            // A query item this version doesn't know is ignored.
            DeepLink.parse(Uri.parse("whenboat://board?from=sf-ferry-building&to=alameda-seaplane&commute=c1")),
        )
        assertNull(DeepLink.parse(Uri.parse("whenboat://board?from=oakland")))
    }

    @Test
    fun sailingLinks() {
        val id = "sfbay:2026-12-07:T1720:sf-ferry-building:alameda-seaplane"
        assertEquals(DeepLink.Sailing(id), DeepLink.parse(Uri.parse("whenboat://sailing/${Uri.encode(id)}")))
        assertEquals(DeepLink.SailingParts("2026-12-07", "sf-ferry-building", "alameda-seaplane"), DeepLink.sailingParts(id))
        // Trip ids may themselves contain ':'.
        assertEquals(
            DeepLink.SailingParts("2026-12-07", "oakland", "sf-ferry-building"),
            DeepLink.sailingParts("sfbay:2026-12-07:OA:12:3:oakland:sf-ferry-building"),
        )
        assertNull(DeepLink.sailingParts("nonsense"))
    }

    /**
     * A shared boat's page is the one https address claimed. The merged
     * manifest, as Android reads it, takes no other, and one handed to the
     * exported activity in an explicit intent isn't read as a route,
     * whatever its host.
     */
    @Test
    fun onlyASharedBoatsHttpsLinkIsClaimed() {
        val app = ApplicationProvider.getApplicationContext<Context>()

        fun opens(link: String): Boolean {
            val view = Intent(Intent.ACTION_VIEW, Uri.parse(link)).addCategory(Intent.CATEGORY_BROWSABLE).setPackage(app.packageName)
            return app.packageManager.queryIntentActivities(view, 0).isNotEmpty()
        }
        assertTrue(opens("whenboat://board?from=oakland&to=sf-ferry-building"))
        assertTrue(opens("whenboat://sailing/x"))
        assertTrue(opens("https://whenboat.app/boat/vela?to=sf-ferry-building&due=2026-12-07T1125"))
        val id = "sfbay:2026-12-07:T1720:sf-ferry-building:alameda-seaplane"
        for (link in listOf(
            "https://whenboat.com/board?from=oakland&to=sf-ferry-building",
            "https://whenboat.com/sailing/${Uri.encode(id)}",
            "https://whenboat.app/",
            "https://whenboat.app/boats",
            "https://whenboat.com/boat/vela",
            "http://whenboat.app/boat/vela",
            "https://whenboat.app/?from=oakland&to=sf-ferry-building",
            "https://whenboat.app/board?from=oakland&to=sf-ferry-building",
            "https://example.com/board?from=oakland&to=sf-ferry-building",
        )) {
            assertFalse(opens(link), "$link opens the app")
            assertNull(DeepLink.parse(Uri.parse(link)), link)
        }
    }

    @Test
    fun aSailingLinkWithoutARealDateIsIgnoredNotACrash() {
        assertNull(DeepLink.sailingParts("sfbay:notadate:T1:sf-ferry-building:alameda-seaplane"))
        assertNull(DeepLink.sailingParts("sfbay:2026-13-45:x:oakland:sf-ferry-building"))
        // Defence in depth: a board for a date that isn't one is simply absent.
        assertNull(Demo.snapshot().dayBoard("sf-ferry-building", "alameda-seaplane", "notadate", Demo.now))
    }
}
