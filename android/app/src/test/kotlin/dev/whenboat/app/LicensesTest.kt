package dev.whenboat.app

import android.content.Context
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.LICENSES
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SettingsScreen
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * What the Android release ships:
 * - the texts of the bundled components' licenses (Apache 2.0 for AndroidX,
 *   Kotlin and kotlinx; the SIL OFL 1.1 for Arimo) are in the APK in full and
 *   Settings shows them, offline;
 * - the build keeps no rule that strips a license file from the APK;
 * - the version name is the Apple apps' (`1.0.0`).
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h1900dp-xxhdpi")
class LicensesTest {
    @get:Rule val compose = createComposeRule()

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val android = generateSequence(File("").absoluteFile) { it.parentFile }.first { File(it, "app/build.gradle.kts").isFile }

    private fun text(asset: String) = LICENSES.single { it.asset == asset }.text(context.assets)

    @Test
    fun theFullLicenseTextsShipInTheApk() {
        assertEquals(
            listOf("licenses/apache-2.0.txt", "licenses/arimo-OFL.txt", "licenses/maplibre-BSD-2.txt"),
            LICENSES.map { it.asset },
        )
        val bsd = text("licenses/maplibre-BSD-2.txt")
        assertTrue(bsd.startsWith("BSD 2-Clause License"), bsd.take(40))
        assertTrue("Copyright (c) 2021 MapLibre contributors" in bsd)
        // Everything in assets/licenses is shown, and nothing shown is missing.
        assertEquals(LICENSES.map { it.asset.substringAfter('/') }.sorted(), context.assets.list("licenses")!!.sorted())
        val apache = text("licenses/apache-2.0.txt")
        assertTrue(apache.startsWith("Apache License"), apache.take(40))
        for (part in listOf(
            "Version 2.0, January 2004",
            "TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION",
            "4. Redistribution.",
            "9. Accepting Warranty or Additional Liability.",
            "END OF TERMS AND CONDITIONS",
        )) {
            assertTrue(part in apache, "the Apache License text has no \"$part\"")
        }
        val ofl = text("licenses/arimo-OFL.txt")
        for (part in listOf(
            "SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007",
            "PERMISSION & CONDITIONS",
            "TERMINATION",
            "DISCLAIMER",
        )) {
            assertTrue(part in ofl, "the Open Font License text has no \"$part\"")
        }
    }

    /** The OFL's copyright line, and the one Settings shows, are the font file's own record. */
    @Test
    fun arimosCopyrightLineIsTheFontsOwn() {
        val font = context.resources.openRawResource(R.font.arimo_variable).use { it.readBytes() }
        val names = String(font, Charsets.UTF_16BE) + String(font.drop(1).toByteArray(), Charsets.UTF_16BE)
        val own =
            assertNotNull(
                Regex("""Copyright \d{4} The Arimo Project Authors \(https://github\.com/googlefonts/arimo\)""").find(names),
            ).value
        assertEquals(own, text("licenses/arimo-OFL.txt").lineSequence().first())
        assertTrue(own in context.getString(R.string.license_ofl_covers))
    }

    @Test
    fun settingsShowsTheLicenseTextsInTheApp() {
        val opened = mutableListOf<String>()
        val links =
            object : UriHandler {
                override fun openUri(uri: String) {
                    opened += uri
                }
            }
        compose.setContent {
            CompositionLocalProvider(LocalUriHandler provides links) {
                WhenBoatTheme {
                    SettingsScreen(
                        Demo.settings,
                        Demo.snapshot(),
                        Demo.now,
                        ClockFormat.H12,
                        true,
                        false,
                        SettingsActions({}, {}, {}, {}, {}, {}, {}),
                    )
                }
            }
        }
        compose.onAllNodesWithTag("license:licenses/apache-2.0.txt").assertCountEquals(0)
        compose.onNodeWithText("Open-source licenses").performScrollTo().performClick()
        // The texts are on screen, from the APK: nothing was opened in a browser.
        assertEquals(emptyList(), opened)
        for (license in LICENSES) {
            val shown =
                compose
                    .onNodeWithTag("license:${license.asset}")
                    .fetchSemanticsNode()
                    .config
                    .getOrNull(SemanticsProperties.Text)
                    ?.joinToString("") { it.text }
            assertEquals(license.text(context.assets), shown, license.asset)
            // Section headers are shown uppercase.
            compose.onNodeWithText(context.getString(license.title), ignoreCase = true).assertExists()
            compose.onNodeWithText(context.getString(license.covers)).assertExists()
        }
        // The page with the data sources is one tap away, and Back closes the reader.
        compose.onNodeWithText("Data sources and other notices").performClick()
        assertEquals(listOf(BuildConfig.LICENSES_URL), opened)
        compose.onNode(hasContentDescription("Back") and hasAnyAncestor(isDialog())).performClick()
        compose.onAllNodesWithTag("license:licenses/apache-2.0.txt").assertCountEquals(0)
        compose.onNodeWithText("Open-source licenses").assertExists()
    }

    @Test
    fun theBuildStripsNoLicenseFileAndCarriesTheReleaseVersion() {
        val gradle = File(android, "app/build.gradle.kts").readText()
        val excludes = Regex("""resources\.excludes\s*\+=\s*setOf\(([^)]*)\)""").findAll(gradle).joinToString { it.groupValues[1] }
        for (name in listOf("AL2.0", "LGPL", "LICENSE", "NOTICE")) assertFalse(name in excludes, "packaging excludes $name: $excludes")
        // One version across the stores: Apple's MARKETING_VERSION.
        val apple = File(android.parentFile, "apple/project.yml").readText()
        val marketing = assertNotNull(Regex("""MARKETING_VERSION:\s*"([^"]+)"""").find(apple)).groupValues[1]
        assertTrue(Regex("""\d+\.\d+\.\d+""").matches(marketing), "MARKETING_VERSION is x.y.z: $marketing")
        assertEquals(marketing, BuildConfig.VERSION_NAME)
    }
}
