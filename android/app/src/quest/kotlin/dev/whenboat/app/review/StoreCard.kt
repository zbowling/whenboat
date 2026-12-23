// Horizon OS has no Play Store, so the app never asks there.
package dev.whenboat.app.review

import android.app.Activity

object StoreCard {
    const val AVAILABLE = false

    @Suppress("UNUSED_PARAMETER")
    fun show(activity: Activity) = Unit
}
