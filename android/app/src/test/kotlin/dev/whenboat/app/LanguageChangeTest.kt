package dev.whenboat.app

import android.app.Application
import android.content.Context
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.locale.AppLanguage
import dev.whenboat.app.locale.AppLocales
import dev.whenboat.app.locale.currentEngineLanguage
import dev.whenboat.app.tile.LeaveTileService
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * A language change is worded once, from resources already in the new
 * language (AppGraph.localesMaybeChanged), and Reset puts the language back
 * to the system's like every other setting. Robolectric: Android 13+'s
 * asynchronous LocaleManager is stood in for by switching the resources
 * after the pick (RuntimeEnvironment.setQualifiers), the way its
 * configuration change arrives on a device.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class LanguageChangeTest {
    @get:Rule val tmp = TemporaryFolder()

    private val app: Application = ApplicationProvider.getApplicationContext()
    private val graphs = mutableListOf<AppGraph>()

    private fun open() = AppGraph(app, tmp.newFolder(), FakeService(offline = true)).also { graphs += it }

    @After fun close() =
        runBlocking {
            graphs.forEach { g ->
                val job = g.scope.coroutineContext[Job]!!
                g.scope.cancel()
                job.join()
            }
        }

    @Test
    fun android13WordsThePickOnceItsConfigurationArrives() {
        val g = open()
        val before = g.languageVersion.value
        // The pick is stored at once, but the app's resources are still English: nothing is worded yet.
        AppLocales.set(app, AppLanguage.Spanish)
        g.localesMaybeChanged()
        assertEquals(before, g.languageVersion.value, "worded from resources still in the old language")
        // The configuration change: the resources and the engine agree, and everything is worded once.
        RuntimeEnvironment.setQualifiers("es-rUS")
        g.localesMaybeChanged()
        assertEquals(before + 1, g.languageVersion.value)
        assertEquals("Ajustes", app.getString(R.string.settings))
        assertEquals("es", currentEngineLanguage(app))
        // The same change seen again (the Application's callback after the Settings row), or a change that
        // isn't the language (rotation, dark mode): nothing more.
        g.localesMaybeChanged()
        RuntimeEnvironment.setQualifiers("+land")
        g.localesMaybeChanged()
        assertEquals(before + 1, g.languageVersion.value)
    }

    @Test
    fun resetPutsAnAndroid13PickBack() =
        runBlocking {
            val g = open()
            AppLocales.set(app, AppLanguage.Vietnamese)
            assertEquals(AppLanguage.Vietnamese, AppLocales.chosen(app))
            g.resetAll()
            assertEquals(AppLanguage.System, AppLocales.chosen(app))
        }

    /** Android 10–12: the pick is applied at once (no configuration change), and Reset clears its preference. */
    @Test
    @Config(sdk = [30])
    fun belowAndroid13ThePickIsWordedAtOnceAndResetClearsIt() =
        runBlocking {
            val g = open()
            val before = g.languageVersion.value
            AppLocales.set(app, AppLanguage.Spanish)
            g.localesMaybeChanged()
            assertEquals(before + 1, g.languageVersion.value)
            assertEquals("Ajustes", app.getString(R.string.settings))
            val prefs = app.getSharedPreferences("app_language", Context.MODE_PRIVATE)
            assertEquals("es", prefs.getString("tag", null))
            g.resetAll()
            assertNull(prefs.getString("tag", null), "Reset clears the stored pick")
            assertEquals(AppLanguage.System, AppLocales.chosen(app))
            assertEquals(before + 2, g.languageVersion.value)
        }

    /** Android 10–12: the tile's service outlives a change of language, and the app's own words in it follow. */
    @Test
    @Config(sdk = [30])
    fun belowAndroid13ARunningTileFollowsThePick() {
        runBlocking {
            app.graph.start()
            app.graph.setDemo(DemoConfig())
        }
        AppLocales.set(app, AppLanguage.Spanish)
        val tile = Robolectric.buildService(LeaveTileService::class.java).create().get()
        AppLocales.set(app, AppLanguage.Vietnamese)
        tile.onStartListening()
        val until = System.currentTimeMillis() + 10_000
        while (tile.qsTile.contentDescription == null && System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        val spoken = tile.qsTile.contentDescription.toString()
        assertTrue(spoken.endsWith("Lịch phà demo"), spoken)
        tile.onStopListening()
    }
}
