package dev.whenboat.app

import dev.whenboat.app.sharing.SharedCounts
import dev.whenboat.core.engine.AgeGroup
import dev.whenboat.core.engine.SharedFeature
import dev.whenboat.core.engine.SharingChoice
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.test.runTest
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import kotlin.test.assertEquals

/** What leaves the phone once a rider chose to share (docs/flows/sharing.md#send-what-was-shared). */
class SharedCountsTest {
    @get:Rule val tmp = TemporaryFolder()

    private val sent = mutableListOf<String>()
    private var choice = SharingChoice(SharingChoice.Choice.Recommended, version = 1, offered = 1)
    private var age = AgeGroup.Unknown

    private fun counts(scope: CoroutineScope) =
        SharedCounts(
            store = SharedCounts.store(tmp.root.resolve("shared.json"), scope),
            post = { sent.add(it) },
            appVersion = "1.3.0-debug",
            sends = { choice.sends(age) },
        )

    @Test
    fun aFeatureCountsOnceADay() =
        runTest {
            val c = counts(backgroundScope)
            repeat(2) { c.used(SharedFeature.LiveBoats, "2026-12-07") }
            c.used(SharedFeature.Widget, "2026-12-07")
            c.used(SharedFeature.LiveBoats, "2026-12-08")
            assertEquals(listOf("live-boats", "widget", "live-boats"), sent.map { it.substringAfter("feature\":\"").substringBefore('"') })
        }

    @Test
    fun anOpenCountsOnceADayAndOnceAMonth() =
        runTest {
            val c = counts(backgroundScope)
            for (day in listOf("2026-12-30", "2026-12-31", "2026-12-31", "2027-01-01")) {
                c.used(SharedFeature.Open, day)
                c.used(SharedFeature.OpenMonth, day)
            }
            assertEquals(
                listOf("open", "open-month", "open", "open", "open-month"),
                sent.map { it.substringAfter("feature\":\"").substringBefore('"') },
            )
        }

    @Test
    fun theBodiesAreExactlyTheContracts() =
        runTest {
            val c = counts(backgroundScope)
            c.used(SharedFeature.OnMyWay, "2026-12-07")
            c.leftFor("sfbay", "alameda-seaplane", 2_000)
            assertEquals(
                listOf(
                    """{"feature":"on-my-way","appVersion":"1.3.0","platform":"android","kind":"feature","schema":1}""",
                    """{"region":"sfbay","terminal":"alameda-seaplane","miles":"1-2","kind":"distance","schema":1}""",
                ),
                sent,
            )
        }

    @Test
    fun aNoWhileItIsMarkedSendsNothing() =
        runTest {
            var asked = 0
            val c =
                SharedCounts(
                    store = SharedCounts.store(tmp.root.resolve("shared.json"), backgroundScope),
                    post = { sent.add(it) },
                    appVersion = "1.3.0",
                    sends = { if (asked++ == 0) listOf("features") else emptyList() },
                )
            c.used(SharedFeature.Widget, "2026-12-07")
            assertEquals(emptyList(), sent)
        }

    @Test
    fun onlyTheChosenKindsAreSent() =
        runTest {
            val c = counts(backgroundScope)

            suspend fun both() {
                c.used(SharedFeature.OnMyWay, "2026-12-07")
                c.leftFor("sfbay", "alameda-seaplane", 2_000)
            }
            choice = SharingChoice()
            both()
            choice = SharingChoice(SharingChoice.Choice.Nothing)
            both()
            choice = SharingChoice(SharingChoice.Choice.Recommended, version = 1)
            age = AgeGroup.Teen
            both()
            assertEquals(emptyList(), sent)
            age = AgeGroup.Adult
            choice = SharingChoice(SharingChoice.Choice.Custom, kinds = listOf("distance"))
            both()
            assertEquals(1, sent.size)
        }
}
