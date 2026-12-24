package dev.whenboat.app

import dev.whenboat.app.age.AgeCheck
import dev.whenboat.core.engine.AgeAnswer
import dev.whenboat.core.engine.AgeGroup
import kotlinx.coroutines.test.runTest
import org.junit.Test
import kotlin.test.assertEquals

/** When the store is asked (age/AgeCheck.kt). The rule itself is in age/cases.json. */
class AgeCheckTest {
    private val age = AgeCheck()

    @Test
    fun asksOnce() =
        runTest {
            assertEquals(AgeGroup.Unanswered, age.group.value)
            age.ask { AgeAnswer.Range(13, 15) }
            age.ask { error("asked twice") }
            assertEquals(AgeGroup.Teen, age.group.value)
        }

    @Test
    fun asksAgainWhenTheStoreCannotBeReached() =
        runTest {
            age.ask { AgeAnswer.Unavailable }
            assertEquals(AgeGroup.Unanswered, age.group.value)
            age.ask { AgeAnswer.Range(0, 12) }
            assertEquals(AgeGroup.Child, age.group.value)
        }

    @Test
    fun aSecondWindowThatFailsKeepsTheAnswer() =
        runTest {
            age.ask {
                age.ask { AgeAnswer.Range(0, 12) }
                AgeAnswer.Unavailable
            }
            assertEquals(AgeGroup.Child, age.group.value)
        }

    @Test
    fun aStoreThatSharesNothingHasNoAgeToGive() =
        runTest {
            age.ask { null }
            assertEquals(AgeGroup.Unknown, age.group.value)
        }
}
