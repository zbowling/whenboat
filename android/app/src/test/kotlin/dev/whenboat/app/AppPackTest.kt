package dev.whenboat.app

import dev.whenboat.app.data.AppPack
import dev.whenboat.app.data.AppPackStore
import dev.whenboat.app.data.WireJson
import dev.whenboat.core.engine.FeatureSettings
import dev.whenboat.core.engine.lay
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import java.util.zip.Deflater
import java.util.zip.DeflaterOutputStream
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** content/app.json: the app pack's index, its words and its settings. */
class AppPackTest {
    @get:Rule val folder = TemporaryFolder()

    private val doc = WireJson.parseToJsonElement(TestFixtures.text("content/app.json")).jsonObject

    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content

    @Test
    fun read() {
        for (c in doc.getValue("read").jsonArray.map { it.jsonObject }) {
            val id = c.text("id")
            val pack = AppPack.read(c.getValue("pack").toString())
            if (c["expect"] is JsonNull) {
                assertNull(pack, id)
                continue
            }
            val want = c.getValue("expect").jsonObject
            assertEquals(want.getValue("revision").jsonPrimitive.int, pack?.revision, id)
            val text = pack?.text.orEmpty().flatMap { (lang, words) -> words.keys.map { "$lang $it" } }
            assertEquals(want.getValue("text").jsonArray.map { it.jsonPrimitive.content }, text.sorted(), id)
        }
        for (text in listOf("", "null", "[]", "{")) assertNull(AppPack.read(text), text)
    }

    @Test
    fun wordsThatFitAreLaidOverTheCatalog() {
        val words = doc.getValue("words").jsonObject
        val catalog =
            words.getValue("catalog").jsonObject.mapValues { (_, t) -> t.jsonObject.mapValues { it.value.jsonPrimitive.content } }
        for (c in words.getValue("cases").jsonArray.map { it.jsonObject }) {
            val (lang, key, template) = listOf("lang", "key", "template").map { c.text(it) }
            val got = lay(mapOf(lang to mapOf(key to template)), catalog)
            val want =
                if (c.getValue("used").jsonPrimitive.boolean) {
                    catalog + (lang to catalog.getValue(lang) + (key to template))
                } else {
                    catalog
                }
            assertEquals(want, got, template)
        }
    }

    @Test
    fun settings() {
        fun of(values: JsonObject) = FeatureSettings().with(values)
        for (c in doc.getValue("settings").jsonArray.map { it.jsonObject }) {
            val want = c.getValue("expect").jsonObject
            assertEquals(7, want.size)
            val expect =
                FeatureSettings(
                    bay3d = want.getValue("bay3d").jsonPrimitive.boolean,
                    likelyBoat = want.getValue("likelyBoat").jsonPrimitive.boolean,
                    parking = want.getValue("parking").jsonPrimitive.boolean,
                    tripCheck = want.getValue("tripCheck").jsonPrimitive.boolean,
                    rating = want.getValue("rating").jsonPrimitive.boolean,
                    ratingDays = want.getValue("ratingDays").jsonPrimitive.int,
                    ratingAlerts = want.getValue("ratingAlerts").jsonPrimitive.int,
                )
            assertEquals(expect, of(c.getValue("values").jsonObject), c.text("id"))
        }
    }

    @Test
    fun aDownloadIsUsedFromTheNextStart() =
        runBlocking {
            val store = AppPackStore({ File("src/main/assets", it).takeIf(File::isFile)?.readBytes() }, File(folder.root, "saved"))
            val shipped = assertNotNull(store.load())
            assertEquals(FeatureSettings(), shipped.settings)

            fun index(revision: Int) = """{"format":1,"revision":$revision,"settings":{"parking":false}}""".toByteArray()

            suspend fun update(revision: Int) =
                store.update(shipped) { path -> index(revision).takeIf { path == "/v1/content/app/1.json" } }
            assertFalse(update(shipped.revision))
            assertTrue(update(shipped.revision + 1))
            assertEquals(FeatureSettings(parking = false), store.load()?.settings)
            assertNull(store.load()?.rules)
        }

    @Test
    fun aPackBringsItsRules() =
        runBlocking {
            val script = File("../../service/content/rules.js").readBytes()
            val sha256 = MessageDigest.getInstance("SHA-256").digest(script).joinToString("") { "%02x".format(it) }
            val index = """{"format":1,"revision":9,"files":{"rules":{"sha256":"$sha256","bytes":${script.size}}}}"""
            val store = AppPackStore({ null }, File(folder.root, "saved"))
            val none = AppPack(1, emptyMap(), emptyMap(), FeatureSettings())

            suspend fun update(file: ByteArray?) =
                store.update(none) { if (it.startsWith("/v1/content/app/")) index.toByteArray() else file }
            assertFalse(update(null))
            assertNull(store.load())
            val packed = ByteArrayOutputStream()
            DeflaterOutputStream(packed, Deflater(9, true)).use { it.write(script) }
            assertTrue(update(packed.toByteArray()))
            assertEquals(script.decodeToString(), store.load()?.rules)
            // The system emptied part of the cache.
            assertTrue(File(folder.root, "saved/$sha256").delete())
            assertNull(store.load())
        }
}
