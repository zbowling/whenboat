// Starts Firebase for the two things that use it, route alerts and crash
// reports. It never starts by itself: its startup provider is removed in the
// manifest. No Analytics. Rules: docs/domain/route-alerts.md.
package dev.whenboat.app.push

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import dev.whenboat.app.BuildConfig
import java.io.IOException

internal object Firebase {
    /** This build's Firebase settings (gradle.properties), or null when any is missing. */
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

    val configured: Boolean get() = options != null

    @Synchronized
    fun start(context: Context): FirebaseApp =
        FirebaseApp.getApps(context).firstOrNull()
            ?: FirebaseApp.initializeApp(context, options ?: throw IOException("no Firebase settings"))
}
