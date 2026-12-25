package dev.whenboat.app

import android.app.Activity
import com.google.android.play.agesignals.AgeSignalsAccessResult
import com.google.android.play.agesignals.AgeSignalsException
import com.google.android.play.agesignals.AgeSignalsResult
import com.google.android.play.agesignals.ApplicableAgeFeaturesResult
import com.google.android.play.agesignals.model.AgeSignalsErrorCode
import com.google.android.play.agesignals.model.AgeSignalsStatus
import com.google.android.play.agesignals.model.ApplicableAgeFeature
import com.google.android.play.agesignals.testing.FakeAgeSignalsManager
import dev.whenboat.app.age.StoreAge
import dev.whenboat.core.engine.AgeAnswer
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.shadows.ShadowLooper
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Google Play's answers as the app reads them (age/StoreAge.kt), from Play's own fake. */
@RunWith(RobolectricTestRunner::class)
class StoreAgeTest {
    private val play = FakeAgeSignalsManager()

    /** What the library throws when it is opened. */
    private var broken: Exception? = null

    private fun answer(): AgeAnswer? {
        var got: AgeAnswer? = null
        runTest {
            val asked = async { StoreAge.ask(Robolectric.buildActivity(Activity::class.java).get()) { broken?.let { throw it } ?: play } }
            while (!asked.isCompleted) {
                testScheduler.runCurrent()
                ShadowLooper.idleMainLooper()
            }
            got = asked.await()
        }
        return got
    }

    private fun mandatory(status: Int) {
        play.setNextApplicableAgeFeaturesResult(
            ApplicableAgeFeaturesResult.builder().setFeatures(setOf(ApplicableAgeFeature.MANDATORY_SHARING)).build(),
        )
        play.setNextAgeSignalsAccessResult(AgeSignalsAccessResult.builder().setAgeSignalsStatus(status).build())
    }

    @Test
    fun asksNothingWhereSharingIsNotMandatory() {
        play.setNextApplicableAgeFeaturesResult(ApplicableAgeFeaturesResult.builder().setFeatures(emptySet()).build())
        assertNull(answer())
    }

    @Test
    fun readsTheRange() {
        mandatory(AgeSignalsStatus.SHARED)
        play.setNextAgeSignalsResult(
            AgeSignalsResult
                .builder()
                .setAgeLower(13)
                .setAgeUpper(15)
                .build(),
        )
        assertEquals(AgeAnswer.Range(13, 15), answer())
    }

    @Test
    fun anUnverifiedRiderHasNoAge() {
        mandatory(AgeSignalsStatus.VERIFICATION_REQUIRED)
        assertEquals(AgeAnswer.NotShared, answer())
    }

    @Test
    fun aFailureIsNoAnswer() {
        play.setNextApplicableAgeFeaturesException(AgeSignalsException(AgeSignalsErrorCode.NETWORK_ERROR))
        assertEquals(AgeAnswer.Unavailable, answer())
    }

    @Test
    fun aPhoneWithoutPlayIsNoAnswer() {
        broken = SecurityException("no Play Store")
        assertEquals(AgeAnswer.Unavailable, answer())
    }
}
