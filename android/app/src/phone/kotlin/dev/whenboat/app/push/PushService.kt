// Route alerts over Firebase Cloud Messaging (docs/domain/route-alerts.md).
// Automatic registration is off in the manifest, so Google is first contacted
// when the rider turns route alerts on. Without Google Play services, or with
// one that is disabled or too old, route alerts aren't offered.
package dev.whenboat.app.push

import android.content.Context
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailabilityLight
import com.google.android.gms.tasks.Task
import com.google.firebase.installations.FirebaseInstallations
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import dev.whenboat.app.graph
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.IOException
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

fun pushTopics(context: Context): PushTopics = FirebaseTopics(context.applicationContext)

private class FirebaseTopics(
    private val context: Context,
) : PushTopics {
    override val available: Boolean
        get() =
            Firebase.configured &&
                GoogleApiAvailabilityLight.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS

    /** While alerts are on, Firebase refreshes the registration by itself ([RouteAlertService.onRegistered]). */
    override fun start() {
        Firebase.start(context)
        FirebaseMessaging.getInstance().isAutoInitEnabled = true
    }

    override suspend fun subscribe(topic: String) {
        FirebaseMessaging.getInstance().subscribeToTopic(topic).done()
    }

    override suspend fun unsubscribe(topic: String) {
        FirebaseMessaging.getInstance().unsubscribeFromTopic(topic).done()
    }

    override suspend fun leave() {
        val messaging = FirebaseMessaging.getInstance()
        messaging.isAutoInitEnabled = false
        messaging.unregister().done()
        FirebaseInstallations.getInstance().delete().done()
    }

    private suspend fun <T> Task<T>.done(): T =
        suspendCancellableCoroutine { waiting ->
            addOnCompleteListener { task ->
                val error = task.exception
                when {
                    task.isSuccessful -> waiting.resume(task.result)
                    else -> waiting.resumeWithException(error as? IOException ?: IOException("Firebase", error))
                }
            }
        }
}

/** Google Play services hands a push to this, starting the app's process if it isn't running. */
class RouteAlertService : FirebaseMessagingService() {
    /** On a worker thread with a few seconds to finish: the notification is up before this returns. */
    override fun onMessageReceived(message: RemoteMessage) {
        runBlocking { graph.routeAlerts.received(message.data) }
    }

    override fun onRegistered(installationId: String) {
        graph.scope.launch { graph.routeAlerts.installationChanged(installationId) }
    }
}
