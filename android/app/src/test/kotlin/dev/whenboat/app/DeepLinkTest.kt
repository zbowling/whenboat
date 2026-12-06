package dev.whenboat.app

import android.net.Uri
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.DeepLink
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNull

@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class DeepLinkTest {
    @Test
    fun boardLinks() {
        assertEquals(
            DeepLink.Board("sf-ferry-building", "alameda-seaplane", "c1"),
            DeepLink.parse(Uri.parse("whenboat://board?from=sf-ferry-building&to=alameda-seaplane&commute=c1")),
        )
        assertEquals(
            DeepLink.Board("oakland", "sf-ferry-building", null),
            DeepLink.parse(Uri.parse("https://whenboat.example/board?from=oakland&to=sf-ferry-building")),
        )
        assertNull(DeepLink.parse(Uri.parse("whenboat://board?from=oakland")))
    }

    @Test
    fun sailingLinks() {
        val id = "sfbay:2026-12-07:T1720:sf-ferry-building:alameda-seaplane"
        assertEquals(DeepLink.Sailing(id), DeepLink.parse(Uri.parse("whenboat://sailing/${Uri.encode(id)}")))
        assertEquals(DeepLink.Sailing(id), DeepLink.parse(Uri.parse("https://whenboat.example/sailing/${Uri.encode(id)}")))
        assertEquals(DeepLink.SailingParts("2026-12-07", "sf-ferry-building", "alameda-seaplane"), DeepLink.sailingParts(id))
        // Trip ids may themselves contain ':'.
        assertEquals(
            DeepLink.SailingParts("2026-12-07", "oakland", "sf-ferry-building"),
            DeepLink.sailingParts("sfbay:2026-12-07:OA:12:3:oakland:sf-ferry-building"),
        )
        assertNull(DeepLink.sailingParts("nonsense"))
    }
}
