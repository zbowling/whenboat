package dev.whenboat.app

import org.junit.Test
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * In memory only (docs/domain/travel-time.md, "In memory only: how it is
 * enforced"), as source and manifest checks: no persistence API and no log
 * in the location code, android.location.Location only in the adapter, the
 * backup rules unchanged (settings.json, which holds only the switch, the
 * browsing mode and the parking minutes), and the permissions exactly
 * coarse + fine, never background.
 */
class HerePrivacyTest {
    private val src = File(System.getProperty("user.dir"), "src")
    private val main = File(src, "main")

    private fun kotlin(dir: File) = dir.walk().filter { it.extension == "kt" }.toList()

    /** The location code: the session, its state, the adapter, the table, the screen model that feeds the engine, the journey line. */
    private val hereFiles: List<File> by lazy {
        kotlin(File(main, "kotlin/dev/whenboat/app/here")) +
            listOf("HereModel.kt", "LocationSettings.kt", "FootnoteText.kt", "JourneyModel.kt", "JourneyRail.kt").map {
                File(main, "kotlin/dev/whenboat/app/ui/$it")
            } +
            File(src, "debug/kotlin/dev/whenboat/app/data/DemoTravel.kt")
    }

    @Test
    fun theLocationCodeHasNoPersistencePathAndNoLog() {
        assertTrue(hereFiles.size >= 7, "found ${hereFiles.map { it.name }}")
        val forbidden =
            listOf(
                "SavedStateHandle",
                "rememberSaveable",
                "onSaveInstanceState",
                "Bundle",
                "Parcelable",
                "Parcelize",
                "DataStore",
                "SharedPreferences",
                "getSharedPreferences",
                "FileOutputStream",
                "writeText",
                "writeBytes",
                "Log.",
                "println",
                "print(",
                "printStackTrace",
                "@Serializable",
            )
        hereFiles.forEach { f ->
            val text = f.readText()
            forbidden.forEach { word ->
                val used = Regex("""(?<![A-Za-z])${Regex.escape(word)}(?![a-z])""").containsMatchIn(text)
                assertTrue(!used, "${f.name} uses $word")
            }
        }
    }

    /** `Location.toString()` prints coordinates: the platform type never leaves the adapter. */
    @Test
    fun androidLocationNeverLeavesTheAdapter() {
        val users =
            (kotlin(File(main, "kotlin")) + kotlin(File(src, "debug/kotlin")) + kotlin(File(src, "woodstock/kotlin")))
                .filter { f -> f.readLines().any { it.trim() == "import android.location.Location" } }
        assertEquals(listOf("LocationSource.kt"), users.map { it.name }, "only the adapter")
        val adapter = File(main, "kotlin/dev/whenboat/app/here/LocationSource.kt").readText()
        // Only LocationManager (and LocationCompat's static readers) are imported; the Location the
        // callback receives is turned into the engine's redacted Fix in the same expression.
        assertTrue("fixOf(" in adapter)
    }

    /** The backup set is still only datastore/settings.json: no location state is in a file at all. */
    @Test
    fun backupsCarryOnlyTheSettingsFile() {
        listOf("res/xml/data_extraction_rules.xml", "res/xml/backup_rules.xml").forEach { rel ->
            val doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(File(main, rel))
            val includes = doc.getElementsByTagName("include")
            val paths =
                (0 until includes.length)
                    .map {
                        includes
                            .item(it)
                            .attributes
                            .getNamedItem("path")
                            .nodeValue
                    }.toSet()
            assertEquals(setOf("datastore/settings.json"), paths, rel)
        }
    }

    @Test
    fun theManifestAsksForCoarseAndFineOnlyNeverBackground() {
        val manifests = listOf(File(main, "AndroidManifest.xml"), File(src, "woodstock/AndroidManifest.xml"))
        // What the manifests declare, without their comments.
        val text = manifests.joinToString("\n") { it.readText().replace(Regex("<!--.*?-->", RegexOption.DOT_MATCHES_ALL), "") }
        val permissions =
            Regex("""<uses-permission\s+android:name="android\.permission\.([A-Z_]+)"""").findAll(text).map { it.groupValues[1] }.toSet()
        assertTrue("ACCESS_COARSE_LOCATION" in permissions)
        assertTrue("ACCESS_FINE_LOCATION" in permissions)
        assertTrue("ACCESS_BACKGROUND_LOCATION" !in text)
        // docs/domain/live-activity.md "Layer 2": exactly one `location`
        // foreground service, the On my way trip's, not exported, and Woodstock's manifest removes it.
        val shared = File(main, "AndroidManifest.xml").readText().replace(Regex("<!--.*?-->", RegexOption.DOT_MATCHES_ALL), "")
        val services = Regex("""<service\s[^>]*foregroundServiceType="([^"]+)"[^>]*>""").findAll(shared).toList()
        assertEquals(listOf("location"), services.map { it.groupValues[1] }, "one location foreground service")
        assertTrue(""".live.TripService"""" in services.single().value && """android:exported="false"""" in services.single().value)
        val woodstock = File(src, "woodstock/AndroidManifest.xml").readText()
        assertTrue(
            Regex("""android:name="\.live\.TripService"\s+tools:node="remove"""").containsMatchIn(woodstock),
            "no trip service in Woodstock",
        )
        assertTrue(
            Regex("""android\.permission\.FOREGROUND_SERVICE_LOCATION"\s+tools:node="remove"""").containsMatchIn(woodstock),
            "no location service permission in Woodstock",
        )
        assertTrue("com.google.android.gms" !in text, "no Play services entry of the app's own")
        // Location is optional hardware.
        assertTrue(Regex("""android\.hardware\.location\.gps"\s+android:required="false"""").containsMatchIn(text))
        assertTrue(Regex("""android\.hardware\.location\.network"\s+android:required="false"""").containsMatchIn(text))
    }

    /**
     * Route alerts (docs/domain/route-alerts.md) and crash reports (docs/flows/sharing.md) are opt-in: Firebase's
     * startup provider is removed, and registering, sending crashes and recording app starts by itself are off, so an
     * app whose rider never turned them on contacts nobody. Only src/phone names Firebase.
     */
    @Test
    fun firebaseStartsOnlyWhenAsked() {
        listOf("whenboat", "woodstock").forEach { flavor ->
            val manifest = File(src, "$flavor/AndroidManifest.xml").readText()
            assertTrue(
                Regex("""FirebaseInitProvider"\s+android:authorities="[^"]+"\s+tools:node="remove"""").containsMatchIn(manifest),
                flavor,
            )
            listOf("firebase_messaging_auto_init_enabled", "firebase_crashlytics_collection_enabled", "firebase_sessions_enabled").forEach {
                assertTrue(Regex("""$it"\s+android:value="false"""").containsMatchIn(manifest), "$flavor $it")
            }
        }

        fun users(library: String) =
            kotlin(
                src,
            ).filter { Regex("^import com\\.google\\.$library\\.", RegexOption.MULTILINE).containsMatchIn(it.readText()) }.map { it.name }
        assertEquals(listOf("Crashlytics.kt", "Firebase.kt", "PushService.kt"), users("firebase").sorted())
        // Play's age range (docs/flows/age.md) answers with Play services' task and error types.
        assertEquals(listOf("PushService.kt", "StoreAge.kt"), users("android\\.gms").sorted())
        assertTrue("analytics" !in File(System.getProperty("user.dir"), "build.gradle.kts").readText().lowercase())
    }

    /** No location, maps or analytics library: the location code uses the platform's own. */
    @Test
    fun noLocationLibraries() {
        val build = File(System.getProperty("user.dir"), "build.gradle.kts").readText()
        listOf("play-services", "gms", "maps", "mapbox", "osmdroid").forEach { word -> assertTrue(word !in build, word) }
    }
}
