package dev.whenboat.app

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.RouteAlertRow
import dev.whenboat.app.ui.RouteAlertsSection
import dev.whenboat.app.ui.RouteAlertsUi
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SettingsScreen
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.RoutePair
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/** Settings → Route alerts: off by default, absent where the build has none, and the routes only while it is on. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h1000dp-xxhdpi")
class RouteAlertsSectionTest {
    @get:Rule val compose = createComposeRule()

    private val vallejo = RouteAlertRow(RoutePair("sf", "vallejo"), "San Francisco and Vallejo")
    private val oakland = RouteAlertRow(RoutePair("oakland", "sf"), "Oakland and San Francisco")

    private fun settings(ui: RouteAlertsUi?) =
        compose.setContent {
            WhenBoatTheme {
                SettingsScreen(
                    settings = Demo.settings,
                    snapshot = Demo.snapshot(),
                    now = Demo.now,
                    clock = ClockFormat.H12,
                    demoOn = false,
                    syncing = false,
                    actions = SettingsActions({}, {}, {}, {}, {}, {}, routeAlerts = ui),
                )
            }
        }

    @Test
    fun aBuildWithoutThemShowsNothing() {
        settings(null)
        compose.onNodeWithText("Route alerts").assertDoesNotExist()
        compose.onNodeWithText("Google", substring = true).assertDoesNotExist()
    }

    @Test
    fun offItSaysWhatItSendsAndListsNoRoute() {
        settings(RouteAlertsUi(choices = listOf(vallejo)))
        compose.onNodeWithText("Google delivers these alerts", substring = true).performScrollTo().assertExists()
        compose.onNodeWithText("Add a route").assertDoesNotExist()
    }

    @Test
    fun theRiderTurnsItOnAddsAndRemovesRoutes() {
        var ui by mutableStateOf(RouteAlertsUi(choices = listOf(vallejo, oakland)))
        val calls = mutableListOf<String>()
        compose.setContent {
            WhenBoatTheme {
                Column {
                    RouteAlertsSection(
                        ui.copy(
                            onToggle = { calls += "toggle $it" },
                            onAdd = { calls += "add ${it.a}" },
                            onRemove = { calls += "remove ${it.a}" },
                        ),
                        resumed = 0,
                    )
                }
            }
        }
        compose.onNode(isToggleable()).performClick()
        ui = ui.copy(on = true)
        compose.onNodeWithText("Add a route to get its alerts.").assertExists()
        compose.onNodeWithText("Add a route").performClick()
        compose.onNodeWithText("San Francisco and Vallejo").performClick()
        compose.onNodeWithText("Cancel").assertDoesNotExist()
        ui = ui.copy(picked = listOf(vallejo), choices = listOf(oakland), waiting = true)
        compose.onNodeWithText("These start once you're online.").assertExists()
        compose.onNodeWithContentDescription("Remove, San Francisco and Vallejo").performClick()
        compose.onAllNodes(isToggleable()).assertCountEquals(1)
        assertEquals(listOf("toggle true", "add sf", "remove sf"), calls)
    }

    @Test
    fun woodstockHasOnlyTheSwitch() {
        compose.setContent {
            WhenBoatTheme {
                Column {
                    RouteAlertsSection(
                        RouteAlertsUi(on = true, picked = listOf(vallejo), choices = listOf(oakland), lists = false),
                        resumed = 0,
                    )
                }
            }
        }
        compose.onNodeWithText("San Francisco and Vallejo").assertDoesNotExist()
        compose.onNodeWithText("Add a route").assertDoesNotExist()
    }
}
