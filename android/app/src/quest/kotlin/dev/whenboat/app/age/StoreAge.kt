// Horizon OS has no Play Store, so there is no age range to ask for.
// Rules: docs/flows/age.md.
package dev.whenboat.app.age

import android.app.Activity
import dev.whenboat.core.engine.AgeAnswer

object StoreAge {
    @Suppress("UNUSED_PARAMETER", "FunctionOnlyReturningConstant")
    fun ask(activity: Activity): AgeAnswer? = null
}
