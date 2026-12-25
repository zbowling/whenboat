// Crash reports (docs/flows/sharing.md): Google's Crashlytics on phones, once
// the rider shares them. It never decides by itself: its own collection stays
// off, so it keeps a crash on the phone until this class says send or delete.
package dev.whenboat.app.sharing

import dev.whenboat.core.engine.AgeGroup
import dev.whenboat.core.engine.SharedKind
import dev.whenboat.core.engine.SharingChoice
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

/** Google's side: Crashlytics on phones, nothing on Horizon OS. It needs no Google Play services. */
interface CrashService {
    /** Whether this build has its Firebase settings. Contacts nobody. */
    val available: Boolean

    /** Watches for a crash from now on, and keeps it on the phone. */
    fun start()

    /** Sends the crashes kept by earlier runs. */
    fun send()

    /** Deletes the crashes kept by earlier runs. */
    fun delete()
}

/** A build with no crash reports. */
object NoCrashService : CrashService {
    override val available = false

    override fun start() = Unit

    override fun send() = Unit

    override fun delete() = Unit
}

class CrashReports(
    private val service: CrashService,
) {
    /**
     * Follows the choice and the age group for as long as the app runs. The
     * first time both allow it, crashes are watched for, and what earlier runs
     * kept is sent if the choice was already made when the app started. If it
     * wasn't, those crashes are from before the yes and are deleted.
     * Flow: docs/flows/sharing.md#send-crash-reports
     */
    suspend fun follow(
        choice: Flow<SharingChoice>,
        age: Flow<AgeGroup>,
    ) {
        if (!service.available) return
        var chosenBefore: Boolean? = null
        var started = false
        combine(choice, age, ::Pair).collect { (chosen, group) ->
            // Read with an age that may share: the choice alone, even while the store hasn't answered.
            val before = chosenBefore ?: (SharedKind.Crashes.wire in chosen.sends(AgeGroup.Adult)).also { chosenBefore = it }
            if (started || SharedKind.Crashes.wire !in chosen.sends(group)) return@collect
            started = true
            service.start()
            if (before) service.send() else service.delete()
        }
    }
}
