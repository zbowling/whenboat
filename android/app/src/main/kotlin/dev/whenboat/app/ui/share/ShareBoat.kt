// Shares a boat from Live boats as a picture, a caption and a link.
// Rules: docs/flows/share-a-boat.md.
package dev.whenboat.app.ui.share

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.core.content.FileProvider
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.ui.rememberEngineLanguage
import dev.whenboat.core.engine.BoatLink
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ShareCard
import dev.whenboat.core.engine.SharedBoat
import dev.whenboat.core.engine.boatSlug
import dev.whenboat.core.engine.instantOrNull
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.shareMessage
import dev.whenboat.core.engine.sharedTrip
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.io.File
import java.time.Instant
import java.util.UUID

private const val QUALITY = 92
private const val TICK_MS = 1_000L

/** The shared pictures kept: another app may still be reading an earlier one. */
private const val KEPT = 8

/**
 * What of a report can be shared. An arrival only while the boat is on its way to its next stop and
 * the timetable's time there is still ahead.
 *
 * Flow: docs/flows/share-a-boat.md#offer-the-arrival-or-the-boat
 */
internal fun shareable(
    v: Vessel,
    name: (String?) -> String?,
    now: Long,
): SharedBoat {
    val docked = v.state == "docked"
    val stop = v.trip?.nextStop?.takeUnless { docked }
    val due = v.trip?.nextStopScheduled?.takeIf { due -> instantOrNull(due)?.let { it.toEpochMilli() > now } == true }
    return SharedBoat(
        name = v.name,
        seen = v.observedAt,
        // An event dock isn't a terminal, so it brings its own name.
        dock = (if (docked) name(v.at) else null) ?: v.event?.takeIf { it.docked }?.name,
        arrival = stop?.let { id -> name(id)?.let { place -> due?.let { SharedBoat.Arrival(id, place, it) } } },
    )
}

/** The boat without its arrival, once the timetable's time for it has passed. */
@Composable
internal fun stillToCome(
    boat: SharedBoat,
    now: () -> Long,
): SharedBoat {
    val due = boat.arrival?.let { parseInstant(it.due).toEpochMilli() }
    val coming by produceState(due != null && due > now(), boat) {
        while (value) {
            delay(TICK_MS)
            value = due != null && due > now()
        }
    }
    return if (coming) boat else boat.copy(arrival = null)
}

/** What a shared link says of its trip now; null for a link to a boat alone, or to a stop that isn't known here. */
@Composable
internal fun sharedTripLine(
    link: BoatLink,
    name: (String?) -> String?,
    now: () -> Long,
    timeZone: String,
    clock: ClockFormat,
): String? {
    val lang = rememberEngineLanguage()
    val place = name(link.to)
    val words = { link.due?.let { due -> place?.let { sharedTrip(due, it, Instant.ofEpochMilli(now()), timeZone, clock, lang) } } }
    // Its time passes between reports too.
    val said by produceState(words(), link, place, timeZone, clock, lang) {
        while (true) {
            value = words()
            delay(TICK_MS)
        }
    }
    return said
}

/**
 * Keeps the picture where another app can be handed it: this app's cache, which Android empties when it needs the
 * room. Each has its own folder, so that a new picture never changes one that was handed over.
 */
internal suspend fun savePicture(
    context: Context,
    name: String,
    picture: Bitmap,
): Uri =
    withContext(Dispatchers.IO) {
        val shared = File(context.cacheDir, "shared")
        shared
            .listFiles()
            .orEmpty()
            .sortedByDescending { it.lastModified() }
            .drop(KEPT - 1)
            .forEach { it.deleteRecursively() }
        val file = File(shared, "${UUID.randomUUID()}/whenboat-${boatSlug(name)}.jpg")
        file.parentFile?.mkdirs()
        file.outputStream().use { picture.compress(Bitmap.CompressFormat.JPEG, QUALITY, it) }
        FileProvider.getUriForFile(context, "${BuildConfig.APPLICATION_ID}.shared", file)
    }

/**
 * The link goes in the message: apps that take a picture often drop a separate link. Mail apps have a
 * subject, and the share sheet a title.
 */
internal fun shareIntent(
    card: ShareCard,
    caption: String,
    picture: Uri?,
): Intent =
    Intent(Intent.ACTION_SEND).apply {
        putExtra(Intent.EXTRA_TEXT, shareMessage(caption, card.url))
        putExtra(Intent.EXTRA_SUBJECT, card.subject)
        putExtra(Intent.EXTRA_TITLE, card.subject)
        if (picture == null) {
            type = "text/plain"
        } else {
            type = "image/jpeg"
            putExtra(Intent.EXTRA_STREAM, picture)
            // The share sheet shows the picture from here, and passes on the right to read it.
            clipData = ClipData.newRawUri(null, picture)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }

/** Flow: docs/flows/share-a-boat.md#hand-it-to-the-device */
internal fun handOver(
    context: Context,
    card: ShareCard,
    caption: String,
    picture: Uri?,
) {
    try {
        context.startActivity(Intent.createChooser(shareIntent(card, caption, picture), null))
    } catch (
        @Suppress("SwallowedException") _: ActivityNotFoundException,
    ) {
        copy(context, card.url)
    }
}

internal fun copy(
    context: Context,
    words: String,
) = context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(null, words))
