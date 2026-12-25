package dev.whenboat.app

import androidx.activity.ComponentActivity
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import dev.whenboat.app.review.ReviewPrompt
import dev.whenboat.app.review.StoreReviews
import dev.whenboat.core.engine.FeatureSettings
import dev.whenboat.core.engine.ReviewTuning
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.File
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** The wait for a calm screen (docs/flows/store-review.md): the moment is taken only after it. */
@RunWith(RobolectricTestRunner::class)
class ReviewPromptTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    @get:Rule val folder = TemporaryFolder()

    private val now = Instant.parse("2026-12-07T16:00:00Z")
    private var calm by mutableStateOf(false)

    private val settle = ReviewTuning.SETTLE.toMillis()

    /** The effect's wait runs on Compose's clock, once the change before it has been composed. */
    private fun pass(millis: Long) {
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(millis)
        compose.waitForIdle()
    }

    @Test
    fun asksOnlyAfterTheAnswerHasBeenAloneOnScreen() {
        val reviews = StoreReviews(File(folder.root, "review.json"), Clock.fixed(now, ZoneOffset.UTC), "1.3.0")
        runBlocking {
            (2..7).forEach { reviews.seen("2026-12-0$it", now.minus(Duration.ofDays(21))) }
            repeat(FeatureSettings().ratingAlerts) { reviews.alertSet(now.plusSeconds(3600)) }
        }
        compose.setContent { ReviewPrompt(reviews, calm, 0L) }
        pass(settle * 2)
        assertNotNull(reviews.moment.value, "a sheet is over the answer")
        calm = true
        pass(settle - 1_000)
        calm = false
        pass(settle)
        assertNotNull(reviews.moment.value, "covered again before the wait was over")
        calm = true
        pass(settle + 1_000)
        assertNull(reviews.moment.value)
    }
}
