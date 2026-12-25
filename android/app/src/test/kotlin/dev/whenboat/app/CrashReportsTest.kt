package dev.whenboat.app

import dev.whenboat.app.sharing.CrashReports
import dev.whenboat.app.sharing.CrashService
import dev.whenboat.core.engine.AgeGroup
import dev.whenboat.core.engine.SharingChoice
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.Test
import kotlin.test.assertEquals

/** When a crash may leave the phone (docs/flows/sharing.md#send-crash-reports). */
class CrashReportsTest {
    private val did = mutableListOf<String>()
    private val yes = SharingChoice(SharingChoice.Choice.Recommended, version = 1, offered = 1)
    private val choice = MutableStateFlow(SharingChoice())
    private val age = MutableStateFlow(AgeGroup.Unanswered)

    private fun TestScope.launchApp(configured: Boolean = true) {
        val service =
            object : CrashService {
                override val available = configured

                override fun start() {
                    did += "start"
                }

                override fun send() {
                    did += "send"
                }

                override fun delete() {
                    did += "delete"
                }
            }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { CrashReports(service).follow(choice, age) }
    }

    @Test
    fun nothingStartsWithoutAYes() =
        runTest {
            launchApp()
            age.value = AgeGroup.Unknown
            choice.value = SharingChoice(SharingChoice.Choice.Nothing)
            choice.value = SharingChoice(SharingChoice.Choice.Custom, kinds = listOf("features"))
            assertEquals(emptyList(), did)
        }

    @Test
    fun aNewYesDeletesWhatCameBefore() =
        runTest {
            launchApp()
            age.value = AgeGroup.Unknown
            choice.value = yes
            assertEquals(listOf("start", "delete"), did)
        }

    @Test
    fun anEarlierYesSendsOnceTheAgeIsKnown() =
        runTest {
            choice.value = yes
            launchApp()
            assertEquals(emptyList(), did)
            age.value = AgeGroup.Adult
            assertEquals(listOf("start", "send"), did)
        }

    @Test
    fun aRiderUnder18SendsNothing() =
        runTest {
            choice.value = yes
            launchApp()
            age.value = AgeGroup.Teen
            assertEquals(emptyList(), did)
        }

    @Test
    fun aSecondYesInOneRunDecidesNothingAgain() =
        runTest {
            choice.value = yes
            age.value = AgeGroup.Unknown
            launchApp()
            choice.value = SharingChoice(SharingChoice.Choice.Nothing)
            choice.value = yes
            assertEquals(listOf("start", "send"), did)
        }

    @Test
    fun aBuildWithoutFirebaseSettingsHasNone() =
        runTest {
            choice.value = yes
            age.value = AgeGroup.Unknown
            launchApp(configured = false)
            assertEquals(emptyList(), did)
        }
}
