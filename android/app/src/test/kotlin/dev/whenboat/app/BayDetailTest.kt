package dev.whenboat.app

import dev.whenboat.app.data.PackFile
import dev.whenboat.app.ui.bay.BayDetail
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import java.util.zip.Deflater
import java.util.zip.DeflaterOutputStream

/** Downloading the city's near models, with the cases `BayDetailTests` (Apple) also checks. */
class BayDetailTest {
    @get:Rule val temporary = TemporaryFolder()

    private val folder by lazy { File(temporary.root, "detail") }
    private val names = listOf("a", "b", "c")
    private val bytes = names.associateWith { name -> ByteArray(1000) { name[0].code.toByte() } }
    private val files = bytes.mapValues { PackFile(sha(it.value), 1000) }

    private fun file(name: String) = files.getValue(name)

    private fun files(vararg names: String) = names.map(::file)

    private val asked = mutableListOf<String>()
    private var answers = true
    private var now = 0L

    /** Holds each answer back until it is let go. */
    private var gate: CompletableDeferred<Unit>? = null

    private fun sha(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun packed(bytes: ByteArray): ByteArray {
        val out = ByteArrayOutputStream()
        DeflaterOutputStream(out, Deflater(Deflater.BEST_COMPRESSION, true)).use { it.write(bytes) }
        return out.toByteArray()
    }

    private fun detail(limit: Long = 1_000_000) =
        BayDetail(folder, CoroutineScope(Dispatchers.Unconfined), { now }, limit, Dispatchers.Unconfined) { path ->
            asked += path
            gate?.await()
            files.entries.firstOrNull { answers && it.value.sha256 in path }?.let { packed(bytes.getValue(it.key)) }
        }

    @Test
    fun aFileIsFetchedOnceAndKept() {
        val first = detail()
        var arrivals = 0
        first.onArrival = { arrivals++ }
        assertFalse(first.has(file("a")))
        first.want(files("a"))
        first.want(files("a"))
        assertTrue(first.has(file("a")))
        assertEquals(1, arrivals)
        assertEquals(listOf("/v1/content/files/${file("a").sha256}.deflate"), asked)
        assertArrayEquals(bytes["a"], first.read(file("a")))
        // The next start has it.
        assertTrue(detail().has(file("a")))
    }

    @Test
    fun onlyWhatTheViewStillNeedsFollows() {
        val detail = detail()
        val held = CompletableDeferred<Unit>().also { gate = it }
        detail.want(files("a", "b"))
        detail.want(files("c"))
        held.complete(Unit)
        assertTrue(detail.has(file("a")) && detail.has(file("c")))
        assertFalse(detail.has(file("b")))
    }

    @Test
    fun theLongestUnusedGoesWhenTheRoomIsFull() {
        val detail = detail(limit = 2000)
        for ((n, name) in listOf("a", "b").withIndex()) {
            detail.want(files(name))
            File(folder, file(name).sha256).setLastModified(1000L * (n + 1))
        }
        // Reading is a use.
        detail.read(file("a"))
        detail.want(files("c"))
        assertTrue(detail.has(file("a")) && detail.has(file("c")))
        assertFalse(detail.has(file("b")))
    }

    @Test
    fun aFailureWaitsBeforeTheNextTry() {
        answers = false
        val detail = detail()
        detail.want(files("a"))
        detail.want(files("a", "b"))
        assertEquals(1, asked.size)
        answers = true
        now = 60_000
        detail.want(files("a"))
        assertTrue(detail.has(file("a")))
    }

    @Test
    fun aLostFileIsNoLongerCountedOn() {
        val detail = detail()
        detail.want(files("a"))
        folder.deleteRecursively()
        assertNull(detail.read(file("a")))
        detail.lost(file("a"))
        assertFalse(detail.has(file("a")))
    }
}
