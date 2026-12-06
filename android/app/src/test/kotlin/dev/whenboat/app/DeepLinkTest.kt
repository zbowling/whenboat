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
            DeepLink.parse(Uri.parse("https://whenboat.com/board?from=oakland&to=sf-ferry-building")),
        )
        assertNull(DeepLink.parse(Uri.parse("whenboat://board?from=oakland")))
    }

    @Test
    fun sailingLinks() {
        val id = "sfbay:2026-12-07:T1720:sf-ferry-building:alameda-seaplane"
        assertEquals(DeepLink.Sailing(id), DeepLink.parse(Uri.parse("whenboat://sailing/${Uri.encode(id)}")))
        assertEquals(DeepLink.Sailing(id), DeepLink.parse(Uri.parse("https://whenboat.com/sailing/${Uri.encode(id)}")))
        assertEquals(DeepLink.SailingParts("2026-12-07", "sf-ferry-building", "alameda-seaplane"), DeepLink.sailingParts(id))
        // Trip ids may themselves contain ':'.
        assertEquals(
            DeepLink.SailingParts("2026-12-07", "oakland", "sf-ferry-building"),
            DeepLink.sailingParts("sfbay:2026-12-07:OA:12:3:oakland:sf-ferry-building"),
        )
        assertNull(DeepLink.sailingParts("nonsense"))
    }

    @Test
    fun aSailingLinkWithoutARealDateIsIgnoredNotACrash() {
        assertNull(DeepLink.sailingParts("sfbay:notadate:T1:sf-ferry-building:alameda-seaplane"))
        assertNull(DeepLink.sailingParts("sfbay:2026-13-45:x:oakland:sf-ferry-building"))
        // Defence in depth: a board for a date that isn't one is simply absent.
        assertNull(Demo.snapshot().dayBoard("sf-ferry-building", "alameda-seaplane", "notadate", Demo.now))
    }
}
