package dev.whenboat.app

import dev.whenboat.app.data.SandboxRules
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** When a downloaded rule is asked, and when the built-in one takes over (docs/domain/content-packs.md#the-rules). */
@RunWith(RobolectricTestRunner::class)
class SandboxRulesTest {
    private val calls = mutableListOf<String>()

    private fun facts(
        now: Int,
        n: Int,
    ) = buildJsonObject {
        put("now", now)
        put("n", n)
    }

    @Test
    fun theSameFactsAreAskedAboutOnce() =
        runTest {
            val rules =
                SandboxRules("var rules;") {
                    calls += it
                    "${calls.size}"
                }
            assertEquals("1", rules.answer("twice", facts(now = 1, n = 2)))
            assertEquals("1", rules.answer("twice", facts(now = 9, n = 2)))
            assertEquals("2", rules.answer("twice", facts(now = 9, n = 3)))
            assertEquals("var rules;\n;JSON.stringify(rules.twice({\"now\":1,\"n\":2}))", calls.first())
        }

    @Test
    fun aRuleThatFailsIsNotAskedAgain() =
        runTest {
            val failures = listOf<suspend () -> String?>({ null }, { error("thrown") }, { awaitCancellation() })
            for (failure in failures) {
                calls.clear()
                val rules =
                    SandboxRules("") {
                        calls += it
                        failure()
                    }
                repeat(2) { assertNull(rules.answer("twice", facts(now = 1, n = it))) }
                assertEquals(1, calls.size)
            }
        }
}
