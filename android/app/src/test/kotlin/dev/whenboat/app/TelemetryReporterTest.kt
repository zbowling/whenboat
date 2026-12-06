package dev.whenboat.app

import dev.whenboat.app.data.TelemetryJson
import dev.whenboat.app.telemetry.TelemetryReporter
import dev.whenboat.core.model.TelemetryBatch
import dev.whenboat.core.model.TelemetrySource
import kotlinx.coroutines.test.runTest
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import kotlin.test.assertEquals

class TelemetryReporterTest {
    @get:Rule val tmp = TemporaryFolder()

    private val sent = mutableListOf<TelemetryBatch>()
    private var enabled = true

    private fun reporter(scope: kotlinx.coroutines.CoroutineScope) =
        TelemetryReporter(
            store = TelemetryReporter.store(tmp.root.resolve("telemetry.json"), scope),
            sender = {
                sent += it
                true
            },
            appVersion = "0.1.0",
            enabled = { enabled },
        )

    @Test
    fun atMostOneEventPerPairPerDay() =
        runTest {
            val r = reporter(backgroundScope)
            r.record("sfbay", "sf-ferry-building", "alameda-seaplane", TelemetrySource.Commute, "2026-12-07")
            r.record("sfbay", "sf-ferry-building", "alameda-seaplane", TelemetrySource.Browse, "2026-12-07")
            r.record("sfbay", "sf-ferry-building", "alameda-seaplane", TelemetrySource.Reminder, "2026-12-07")
            assertEquals(1, sent.size)
            // The reverse direction is a different pair.
            r.record("sfbay", "alameda-seaplane", "sf-ferry-building", TelemetrySource.Commute, "2026-12-07")
            assertEquals(2, sent.size)
            // A new day counts again.
            r.record("sfbay", "sf-ferry-building", "alameda-seaplane", TelemetrySource.Commute, "2026-12-08")
            assertEquals(3, sent.size)
        }

    @Test
    fun nothingIsSentWhenTheSettingIsOff() =
        runTest {
            enabled = false
            reporter(backgroundScope).record("sfbay", "a", "b", TelemetrySource.Browse, "2026-12-07")
            assertEquals(0, sent.size)
        }

    @Test
    fun payloadIsExactlyTheContractShape() =
        runTest {
            reporter(backgroundScope).record("sfbay", "sf-ferry-building", "alameda-seaplane", TelemetrySource.Commute, "2026-12-07")
            assertEquals(
                """{"schema":1,"platform":"android","appVersion":"0.1.0","events":[""" +
                    """{"type":"route","region":"sfbay","from":"sf-ferry-building","to":"alameda-seaplane","source":"commute"}]}""",
                TelemetryJson.encodeToString(TelemetryBatch.serializer(), sent.single()),
            )
        }
}
