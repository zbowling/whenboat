package dev.whenboat.app

import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SettingsScreen
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.timetableSummary
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/** Settings → About's items in the order docs/design/components.md ("About") gives both apps. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h3000dp-xxhdpi")
class SettingsAboutTest {
    @get:Rule val compose = createComposeRule()

    private val now = parseInstant("${TwoOperators.MON}T16:51:00-08:00")
    private var asked = 0

    private fun show(snapshot: TimetableSnapshot) =
        compose.setContent {
            WhenBoatTheme {
                SettingsScreen(
                    settings = AppSettings.fresh(),
                    snapshot = snapshot,
                    now = now,
                    clock = ClockFormat.H12,
                    demoOn = false,
                    syncing = false,
                    actions = SettingsActions({}, { asked++ }, {}, {}, onClips = {}),
                )
            }
        }

    /** [lines] from top to bottom; each is on screen once. */
    private fun assertInOrder(lines: List<String>) {
        val tops = lines.map { compose.onNodeWithText(it, substring = it.endsWith("…")).getUnclippedBoundsInRoot().top }
        assertEquals(lines, lines.zip(tops).sortedBy { it.second }.map { it.first })
    }

    @Test
    fun theItemsAreInTheOrderBothAppsShare() {
        val snapshot = TwoOperators.snapshot(now)
        show(snapshot)
        assertInOrder(
            // The policy is Privacy's, above About.
            listOf("PRIVACY", "Privacy policy", "ABOUT", "${appName()} ${BuildConfig.VERSION_NAME}", "What it can do") +
                timetableSummary(snapshot) +
                listOf("Update now", "Terms", "Open-source licenses", "Support", "RESET"),
        )
    }

    @Test
    fun withNoTimetableItSaysSoAndCanStillUpdate() {
        show(TwoOperators.snapshot(now).copy(manifest = null, days = emptyMap()))
        assertInOrder(listOf("${appName()} ${BuildConfig.VERSION_NAME}", "No timetable downloaded yet.", "Update now", "Terms"))
        compose.onNodeWithText("Update now").performScrollTo().performClick()
        assertEquals(1, asked)
    }

    private fun appName() =
        androidx.test.core.app.ApplicationProvider
            .getApplicationContext<android.app.Application>()
            .getString(R.string.app_name)
}
