// Google Play's in-app review card. src/quest has the Horizon OS side, which
// has no Play Store. Rules: docs/flows/store-review.md.
package dev.whenboat.app.review

import android.app.Activity
import com.google.android.play.core.review.ReviewManagerFactory

object StoreCard {
    const val AVAILABLE = true

    /**
     * Play decides whether a card shows and never says, so nothing follows
     * from the result. Without the Play Store the request fails and nothing
     * shows.
     */
    fun show(activity: Activity) {
        val manager = ReviewManagerFactory.create(activity)
        manager.requestReviewFlow().addOnSuccessListener { info ->
            if (!activity.isFinishing && !activity.isDestroyed) manager.launchReviewFlow(activity, info)
        }
    }
}
