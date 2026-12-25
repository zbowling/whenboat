// Google Play's age range. src/quest has the Horizon OS side, which has no
// Play Store.
package dev.whenboat.app.age

import android.app.Activity
import com.google.android.gms.tasks.Task
import com.google.android.play.agesignals.AgeSignalsAccessRequest
import com.google.android.play.agesignals.AgeSignalsManager
import com.google.android.play.agesignals.AgeSignalsManagerFactory
import com.google.android.play.agesignals.AgeSignalsRequest
import com.google.android.play.agesignals.ApplicableAgeFeaturesRequest
import com.google.android.play.agesignals.model.AgeSignalsStatus
import com.google.android.play.agesignals.model.ApplicableAgeFeature
import dev.whenboat.core.engine.AgeAnswer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

object StoreAge {
    suspend fun ask(activity: Activity): AgeAnswer? = ask(activity) { AgeSignalsManagerFactory.create(activity.applicationContext) }

    /**
     * Only where Play must share the age range, so no one else sees a request.
     * A phone without the Play Store, or with a broken one, gives no answer, whatever its library throws.
     * Flow: docs/flows/age.md#ask-the-store
     */
    @Suppress("TooGenericExceptionCaught")
    internal suspend fun ask(
        activity: Activity,
        open: () -> AgeSignalsManager,
    ): AgeAnswer? =
        try {
            val manager = open()
            val features = manager.getApplicableAgeFeatures(ApplicableAgeFeaturesRequest.builder().build()).await().features()
            if (ApplicableAgeFeature.MANDATORY_SHARING in features) shared(manager, activity) else null
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            AgeAnswer.Unavailable
        }

    private suspend fun shared(
        manager: AgeSignalsManager,
        activity: Activity,
    ): AgeAnswer {
        val access = manager.requestAgeSignalsAccess(AgeSignalsAccessRequest.builder().setActivity(activity).build()).await()
        if (access.ageSignalsStatus() != AgeSignalsStatus.SHARED) return AgeAnswer.NotShared
        val age = manager.checkAgeSignals(AgeSignalsRequest.builder().build()).await()
        return AgeAnswer.Range(age.ageLower(), age.ageUpper())
    }

    private suspend fun <T> Task<T>.await(): T =
        suspendCancellableCoroutine { waiter ->
            addOnSuccessListener { waiter.resume(it) }
            addOnFailureListener { waiter.resumeWithException(it) }
        }
}
