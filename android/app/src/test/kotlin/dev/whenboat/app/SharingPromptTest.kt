package dev.whenboat.app

import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.sharing.SharingPrompt
import dev.whenboat.core.engine.AgeGroup
import dev.whenboat.core.engine.SharingAction
import dev.whenboat.core.engine.SharingAsk
import dev.whenboat.core.engine.SharingChoice
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.Test
import kotlin.test.assertEquals

/** When `Help improve WhenBoat?` shows, and what each way out of it saves (docs/flows/sharing.md). */
@OptIn(ExperimentalCoroutinesApi::class)
class SharingPromptTest {
    private val available = MutableStateFlow(true)
    private val settings = MutableStateFlow<AppSettings?>(AppSettings.fresh())
    private val age = MutableStateFlow(AgeGroup.Unknown)
    private val setUp = MutableStateFlow(true)
    private val onTrip = MutableStateFlow(false)

    private fun TestScope.prompt() =
        SharingPrompt(available, settings.filterNotNull(), age, setUp, onTrip, backgroundScope) { change ->
            settings.value = change(settings.value!!)
        }

    private fun test(body: suspend TestScope.() -> Unit) = runTest(UnconfinedTestDispatcher(), testBody = body)

    private val saved get() = settings.value!!.sharing

    @Test
    fun anOrdinaryLaunchAsks() =
        test {
            val p = prompt()
            assertEquals(SharingAsk.None, p.ask.value)
            p.opened(ordinary = true)
            assertEquals(SharingAsk.Full, p.ask.value)
        }

    @Test
    fun aWidgetOrLinkDoesNot() =
        test {
            val p = prompt()
            p.opened(ordinary = false)
            assertEquals(SharingAsk.None, p.ask.value)
        }

    @Test
    fun aBuildWithNothingToShareNeverAsks() =
        test {
            available.value = false
            val p = prompt()
            p.opened(ordinary = true)
            assertEquals(SharingAsk.None, p.ask.value)
        }

    @Test
    fun itWaitsForTheSettingsTheAgeAndTheTrip() =
        test {
            settings.value = null
            age.value = AgeGroup.Unanswered
            setUp.value = false
            val p = prompt()
            p.opened(ordinary = true)
            settings.value = AppSettings.fresh()
            assertEquals(SharingAsk.None, p.ask.value)
            age.value = AgeGroup.Adult
            assertEquals(SharingAsk.None, p.ask.value)
            setUp.value = true
            assertEquals(SharingAsk.Full, p.ask.value)
        }

    @Test
    fun choosingSavesAndEndsIt() =
        test {
            val p = prompt()
            p.opened(ordinary = true)
            p.choose(SharingAction.Recommended)
            assertEquals(SharingAsk.None, p.ask.value)
            assertEquals(SharingChoice().after(SharingAction.Recommended), saved)
        }

    @Test
    fun leavingAsksOnceMoreAtTheNextLaunchThenNever() =
        test {
            val first = prompt()
            first.opened(ordinary = true)
            // Left from another page, before the question showed.
            first.left()
            assertEquals(0, saved.closed)
            first.onScreen = true
            first.left()
            assertEquals(SharingAsk.None, first.ask.value)
            // The app going to the background again isn't a second time.
            first.left()
            assertEquals(1, saved.closed)

            val second = prompt()
            second.opened(ordinary = true)
            assertEquals(SharingAsk.Full, second.ask.value)
            second.onScreen = true
            second.left()

            val third = prompt()
            third.opened(ordinary = true)
            assertEquals(SharingAsk.None, third.ask.value)
            assertEquals(SharingChoice.Choice.NotSet, saved.choice)
        }
}
