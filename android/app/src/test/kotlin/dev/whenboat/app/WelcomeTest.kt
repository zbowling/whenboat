package dev.whenboat.app

import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.welcome.Welcome
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.WELCOME_NEWS
import dev.whenboat.core.engine.WelcomeState
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** What this process keeps of the first launch and the sheet after an update (docs/flows/welcome.md). */
@OptIn(ExperimentalCoroutinesApi::class)
class WelcomeTest {
    private val settings = MutableStateFlow<AppSettings?>(null)

    private fun TestScope.welcome() =
        Welcome(settings.filterNotNull(), backgroundScope) { change -> settings.value = change(settings.value ?: AppSettings.fresh()) }

    private fun test(body: suspend TestScope.() -> Unit) = runTest(UnconfinedTestDispatcher(), testBody = body)

    @Test
    fun nothingIsKnownUntilTheSettingsAreRead() =
        test {
            val w = welcome()
            assertNull(w.state.value)
            settings.value = AppSettings.fresh()
            assertEquals(WelcomeState(), w.state.value)
        }

    @Test
    fun theSheetCountsOnlyWhileItIsSeenAndEndsAfterTwoVisits() =
        test {
            settings.value = AppSettings.fresh()
            val first = welcome()
            first.left()
            assertEquals(0, settings.value!!.welcome.shown)
            assertFalse(first.asked.value)
            first.newsOnScreen = true
            first.left()
            assertEquals(1, settings.value!!.welcome.shown)
            // Not again until the app starts again.
            assertTrue(first.asked.value)
            val second = welcome()
            second.newsOnScreen = true
            second.left()
            assertEquals(WELCOME_NEWS, settings.value!!.welcome.news)
        }

    @Test
    fun aPinIsKeptOnceAndInOrder() =
        test {
            settings.value = AppSettings.fresh()
            val w = welcome()
            val (a, b) = RoutePair.of("x", "y") to RoutePair.of("a", "b")
            w.pin(listOf(a))
            w.pin(listOf(b, a))
            assertEquals(listOf(a, b), settings.value!!.pins)
            w.unpin(a)
            assertEquals(listOf(b), settings.value!!.pins)
        }
}
