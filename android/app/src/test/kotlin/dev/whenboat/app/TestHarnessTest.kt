package dev.whenboat.app

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.Job
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertIs
import kotlin.test.assertTrue

/**
 * The guard against GlanceSurfacesTest's CI flake (GitHub run 47640023429):
 * a test that doesn't name its own Application runs on TestWhenBoatApplication
 * (src/test/resources/robolectric.properties), and its afterTest leaves no
 * background startup running into the next test. Without the properties file
 * Robolectric would quietly use the manifest's WhenBoatApplication, and this
 * fails.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class TestHarnessTest {
    @Test
    fun robolectricRunsTheAppWhoseStartupStopsAfterEachTest() {
        val app = assertIs<TestWhenBoatApplication>(ApplicationProvider.getApplicationContext<Application>())
        val job = app.graph.scope.coroutineContext[Job]!!
        app.afterTest(TestHarnessTest::class.java.getMethod("robolectricRunsTheAppWhoseStartupStopsAfterEachTest"))
        assertTrue(job.isCompleted, "the graph's startup is still running")
    }
}
