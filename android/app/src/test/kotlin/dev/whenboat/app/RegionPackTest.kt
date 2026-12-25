package dev.whenboat.app

import dev.whenboat.app.data.RegionContent
import dev.whenboat.app.data.RegionPack
import dev.whenboat.app.data.RegionStore
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.data.inflate
import dev.whenboat.core.engine.ConnectionRule
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.decodeFromJsonElement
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

private fun asset(path: String): ByteArray? = File("src/main/assets", path).takeIf { it.isFile }?.readBytes()

/** The region pack in the app, with no download beside it. */
fun bundledRegion(): RegionContent? = RegionStore("sfbay", ::asset, File("build/no-region")).load()

/** content/region.json: the region pack's index. */
class RegionPackTest {
    @Test
    fun read() {
        val doc = WireJson.parseToJsonElement(TestFixtures.text("content/region.json")).jsonObject
        for (c in doc.getValue("read").jsonArray.map { it.jsonObject }) {
            val id = c.getValue("id").jsonPrimitive.content
            val pack = RegionPack.read(c.getValue("pack").toString(), "sfbay")
            if (c["expect"] is JsonNull) {
                assertNull(pack, id)
                continue
            }
            val want = c.getValue("expect").jsonObject
            assertEquals(want.getValue("revision").jsonPrimitive.int, pack?.revision, id)
            assertEquals(want.getValue("files").jsonArray.map { it.jsonPrimitive.content }, pack?.files?.keys?.sorted(), id)
            assertEquals(WireJson.decodeFromJsonElement<List<ConnectionRule>>(want.getValue("connections")), pack?.connections("sfbay"), id)
        }
        for (text in listOf("", "null", "[]", "{")) assertNull(RegionPack.read(text, "sfbay"), text)
    }
}

/** The copy in the app, a download beside it, and an API that serves a pack. */
class RegionStoreTest {
    @get:Rule val folder = TemporaryFolder()

    /** The committed table's JSON with some fields changed. */
    private fun table(vararg change: Pair<String, JsonElement>): ByteArray {
        val json = inflate(asset("travel/sfbay-travel.deflate")!!)!!.decodeToString()
        return JsonObject(WireJson.parseToJsonElement(json).jsonObject + change).toString().toByteArray()
    }

    private fun version(name: String) = table("version" to JsonPrimitive(name))

    private fun deflate(bytes: ByteArray) =
        ByteArrayOutputStream().also { out -> DeflaterOutputStream(out, Deflater(9, true)).use { it.write(bytes) } }.toByteArray()

    private fun update(
        store: RegionStore,
        revision: Int,
        travel: ByteArray,
    ): Boolean {
        val sha = MessageDigest.getInstance("SHA-256").digest(travel).joinToString("") { "%02x".format(it) }
        val files = """{"travel":{"sha256":"$sha","bytes":${travel.size}}}"""
        val bodies =
            mapOf(
                "/v1/content/regions/sfbay/1.json" to
                    """{"format":1,"revision":$revision,"region":"sfbay","files":$files}""".toByteArray(),
                "/v1/content/files/$sha.deflate" to deflate(travel),
            )
        return runBlocking { store.update(store.load()!!.pack) { bodies[it] } }
    }

    @Test
    fun theAppsCopyIsUsedUntilANewerOneIsWhole() {
        val store = RegionStore("sfbay", ::asset, File(folder.root, "saved"))
        val shipped = assertNotNull(store.load())
        val version = assertNotNull(shipped.travel()).version
        val next = shipped.pack.revision + 1
        // A table that is made up, another region's or in another format is not taken.
        val bad =
            listOf(
                "synthetic" to JsonPrimitive(true),
                "region" to JsonPrimitive("puget"),
                "apiVersion" to JsonPrimitive(2),
                "terminals" to JsonPrimitive(1),
            )
        for (change in bad) assertFalse(update(store, next, table(change)), "$change")
        assertEquals(shipped.pack.revision, store.load()?.pack?.revision)

        assertTrue(update(store, next, version("tt-next")))
        val newer = assertNotNull(store.load())
        assertEquals(next to "tt-next", newer.pack.revision to newer.travel()?.version)
        assertTrue(newer.pack.connections("sfbay").isEmpty(), "the tables of the pack in use, never a mix")
        assertEquals(version, shipped.travel()?.version, "the pack in use stays readable")

        // The one after keeps the files of the pack in use.
        assertTrue(update(store, next + 1, version("tt-later")))
        assertEquals("tt-next", newer.travel()?.version)
        assertEquals("tt-later", store.load()?.travel()?.version)
    }

    @Test
    fun withoutACopyInTheAppThereIsNone() = assertNull(RegionStore("sfbay", { null }, File(folder.root, "saved")).load())
}
