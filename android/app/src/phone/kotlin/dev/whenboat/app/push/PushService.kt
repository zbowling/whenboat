// Route alerts over Firebase Cloud Messaging (docs/domain/route-alerts.md).
// Firebase never starts by itself: its startup provider is removed in the
// manifest and automatic registration is off, so Google is first contacted
// when the rider turns route alerts on. No Analytics.
package dev.whenboat.app.push

import android.content.Context
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailabilityLight
import com.google.android.gms.tasks.Task
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.installations.FirebaseInstallations
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import dev.whenboat.app.BuildConfig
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
    private val options: FirebaseOptions? by lazy {
        val values = listOf(BuildConfig.FIREBASE_PROJECT, BuildConfig.FIREBASE_SENDER, BuildConfig.FIREBASE_APP, BuildConfig.FIREBASE_KEY)
        if (values.any { it.isEmpty() }) return@lazy null
        FirebaseOptions
            .Builder()
            .setProjectId(BuildConfig.FIREBASE_PROJECT)
            .setGcmSenderId(BuildConfig.FIREBASE_SENDER)
            .setApplicationId(BuildConfig.FIREBASE_APP)
            .setApiKey(BuildConfig.FIREBASE_KEY)
            .build()
    }

    override val available: Boolean
        get() =
            options != null &&
                GoogleApiAvailabilityLight.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS

    /** While alerts are on, Firebase refreshes the registration by itself ([RouteAlertService.onRegistered]). */
    override fun start() {
        app()
        FirebaseMessaging.getInstance().isAutoInitEnabled = true
    }

    @Synchronized
    private fun app(): FirebaseApp =
        FirebaseApp.getApps(context).firstOrNull()
            ?: FirebaseApp.initializeApp(context, options ?: throw IOException("no Firebase settings"))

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
