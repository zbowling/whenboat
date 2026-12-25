// Crash reports over Firebase Crashlytics (docs/flows/sharing.md). The manifest
// turns its own collection off and this never turns it on, so it sends nothing
// but the crashes CrashReports tells it to, and no record of app starts. No
// custom keys, logs or user ID: a report holds what the library puts in it.
package dev.whenboat.app.sharing

import android.content.Context
import com.google.firebase.crashlytics.FirebaseCrashlytics
import dev.whenboat.app.push.Firebase

fun crashService(context: Context): CrashService = Crashlytics(context.applicationContext)

private class Crashlytics(
    private val context: Context,
) : CrashService {
    override val available: Boolean get() = Firebase.configured

    override fun start() {
        Firebase.start(context)
    }

    override fun send() = FirebaseCrashlytics.getInstance().sendUnsentReports()

    override fun delete() = FirebaseCrashlytics.getInstance().deleteUnsentReports()
}
