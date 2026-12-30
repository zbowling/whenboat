package dev.whenboat.app

import dev.whenboat.app.ui.bay.BayStore
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayOutputStream
import java.io.File
import java.lang.ref.WeakReference
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.zip.Deflater
import java.util.zip.DeflaterOutputStream

/** The copy in the app, a download beside it, and an API that serves a pack. */
class BayStoreTest {
    @get:Rule val folder = TemporaryFolder()

    private val shipped = files("bay")
    private val saved by lazy { File(folder.root, "saved") }
    private lateinit var store: BayStore

    @Before
    fun bundle() {
        val index = index(1, files("bay"))
        store = BayStore({ name -> if (name == "bay.json") index else shipped[name.removeSuffix(".glb")] }, saved)
    }

    /** One triangle a model, in the format `BayMesh` reads. */
    private fun model(names: List<String>): ByteArray {
        val meshes =
            names.joinToString(",") {
                """{"name":"$it","primitives":[{"attributes":{"POSITION":0,"NORMAL":1,"COLOR_0":2},"indices":3}]}"""
            }
        val views =
            listOf(
                0 to 36,
                36 to 36,
                72 to 36,
                108 to 6,
            ).joinToString(",") { """{"byteOffset":${it.first},"byteLength":${it.second}}""" }
        val vectors = (0..2).joinToString(",") { """{"bufferView":$it,"componentType":5126,"count":3,"type":"VEC3"}""" }
        val corners = """{"bufferView":3,"componentType":5123,"count":3,"type":"SCALAR"}"""
        var text = """{"meshes":[$meshes],"bufferViews":[$views],"accessors":[$vectors,$corners]}"""
        while (text.length % 4 != 0) text += " "
        val body = 116
        val file = ByteBuffer.allocate(28 + text.length + body).order(ByteOrder.LITTLE_ENDIAN)
        listOf(0x46546C67, 2, file.capacity(), text.length, 0x4E4F534A).forEach(file::putInt)
        file.put(text.toByteArray())
        listOf(body, 0x004E4942).forEach(file::putInt)
        repeat(27) { file.putFloat(0.5f) }
        listOf(0, 1, 2, 0).forEach { file.putShort(it.toShort()) }
        return file.array()
    }

    private fun files(
        vararg land: String,
        gemini: String = "gemini",
    ) = mapOf(
        "bay" to model(land.toList()),
        "ferry" to model(listOf("ferry")),
        "selection" to model(listOf("selection")),
        "gemini" to model(listOf(gemini)),
    )

    private fun sha(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun index(
        revision: Int,
        files: Map<String, ByteArray>,
    ): ByteArray {
        val listed = files.entries.joinToString(",") { """"${it.key}":{"sha256":"${sha(it.value)}","bytes":${it.value.size}}""" }
        return """{"format":2,"revision":$revision,"land":"bay","files":{$listed}}""".toByteArray()
    }

    private fun deflate(bytes: ByteArray) =
        ByteArrayOutputStream().also { out -> DeflaterOutputStream(out, Deflater(9, true)).use { it.write(bytes) } }.toByteArray()

    /** What the API answers, by path, and what it was asked for. */
    private inner class Server(
        revision: Int,
        files: Map<String, ByteArray>,
        spoil: (ByteArray) -> ByteArray = { deflate(it) },
    ) {
        private val bodies =
            files.values.associate { "/v1/content/files/${sha(it)}.deflate" to spoil(it) } +
                ("/v1/content/bay/2.json" to index(revision, files))
        val asked = mutableListOf<String>()

        fun get(path: String): ByteArray? {
            asked += path
            return bodies[path]
        }
    }

    private fun update(server: Server) = runBlocking { store.update(store.load()!!.pack) { server.get(it) } }

    @Test
    fun aNewerPackIsDownloadedForTheNextLoad() {
        assertEquals(listOf("bay"), store.load()!!.land.map { it.name })
        val next = files("bay", "piers")
        val server = Server(2, next)
        assertTrue(update(server))
        // Only the land changed, so only it was fetched.
        assertEquals(listOf("/v1/content/bay/2.json", "/v1/content/files/${sha(next.getValue("bay"))}.deflate"), server.asked)
        val models = store.load()!!
        assertEquals(2, models.pack.revision)
        assertEquals(listOf("bay", "piers"), models.land.map { it.name })
        assertEquals(setOf("ferry", "selection", "gemini"), models.fleet.keys)
        // It is up to date now.
        assertFalse(update(server))
        assertEquals(3, server.asked.size)
    }

    /** The models' memory is free again once they are on the GPU, and the land is read again for a picture. */
    @Test
    @Suppress("ExplicitGarbageCollectionCall") // What is still held is what the test is about.
    fun theMapKeepsNoModel() {
        var models = store.load()
        val gone = (models!!.land + models.fleet.values).map(::WeakReference)
        val kept = models.kept
        models = null
        repeat(50) {
            if (gone.any { it.get() != null }) {
                System.gc()
                Thread.sleep(20)
            }
        }
        assertTrue(gone.all { it.get() == null })
        assertEquals(listOf("bay"), kept.land().map { it.name }.toList())
    }

    @Test
    fun aBadDownloadLeavesTheCopyInUse() {
        val next = files("bay", "piers")
        assertFalse(update(Server(1, next)))
        assertFalse(update(Server(2, next) { deflate(it.copyOf().also { b -> b[b.size - 1] = 9 }) }))
        assertFalse(update(Server(2, next) { deflate(it + it) }))
        assertFalse(update(Server(2, next) { it }))
        // Whole files that aren't the models they should be.
        assertFalse(update(Server(2, files("hills"))))
        assertFalse(update(Server(2, files("bay", gemini = "pyxis"))))
        assertEquals(1, store.load()!!.pack.revision)
    }

    @Test
    fun anOlderDownloadThatEndsLastLeavesTheNewerOne() {
        val late = Server(2, files("bay", "piers"))
        val newer = Server(3, files("bay", "hills"))
        val current = store.load()!!.pack
        val kept =
            runBlocking {
                store.update(current) { path ->
                    if (path.endsWith(".deflate")) assertTrue(store.update(current) { newer.get(it) })
                    late.get(path)
                }
            }
        assertFalse(kept)
        assertEquals(3, store.load()!!.pack.revision)
    }

    @Test
    fun aDownloadThatLostAFileIsFetchedAgain() {
        val next = files("bay", "piers")
        assertTrue(update(Server(2, next)))
        assertTrue(File(saved, sha(next.getValue("bay"))).delete())
        assertEquals(1, store.load()!!.pack.revision)
        assertTrue(update(Server(2, next)))
        assertEquals(2, store.load()!!.pack.revision)
    }

    @Test
    fun aNewerPackDropsTheFilesOfTheOldOne() {
        assertTrue(update(Server(2, files("bay", "piers"))))
        assertTrue(update(Server(3, files("bay", "hills"))))
        // The copy in use (2) keeps its land until the next one replaces it.
        assertEquals(3, saved.list()!!.size)
        assertTrue(update(Server(4, files("bay", "trees"))))
        assertFalse(File(saved, sha(model(listOf("bay", "piers")))).exists())
    }

    @Test
    fun withoutACopyInTheAppNothingIsDrawn() = assertNull(BayStore({ null }, saved).load())
}
