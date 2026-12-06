package dev.whenboat.app

import android.os.Looper
import kotlinx.coroutines.Job
import org.robolectric.Shadows.shadowOf
import org.robolectric.TestLifecycleApplication
import java.lang.reflect.Method

/**
 * The app as Robolectric tests run it (test/resources/robolectric.properties).
 *
 * WhenBoatApplication.onCreate starts the graph on a background dispatcher:
 * it reads the cache, installs the bundled timetable and, last, refreshes the
 * live countdown, which cancels every countdown notification it doesn't own.
 * Robolectric keeps posted notifications in one static map for the whole
 * sandbox, shared by every Application a later test creates, so a startup
 * still running when its test ended (a slow CI runner decoding the bundle)
 * could cancel the countdown a later test had just posted: GlanceSurfacesTest's
 * intermittent NoSuchElementException. Each test now ends its own startup
 * before the next one begins.
 */
class TestWhenBoatApplication :
    WhenBoatApplication(),
    TestLifecycleApplication {
    override fun beforeTest(method: Method) = Unit

    override fun prepareTest(test: Any) = Unit

    /**
     * Cancels the graph's work and waits until it has stopped. Some of it
     * resumes on the main thread, which is this one with its looper paused,
     * so the looper is run while waiting.
     */
    override fun afterTest(method: Method) {
        val job = graph.scope.coroutineContext[Job]!!
        job.cancel()
        val until = System.currentTimeMillis() + STOP_TIMEOUT_MS
        while (!job.isCompleted) {
            check(System.currentTimeMillis() < until) { "the app's background startup didn't stop" }
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(1)
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MS = 30_000L
    }
}
