package dev.whenboat.app.ui.share

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.R
import dev.whenboat.app.ui.Choice
import dev.whenboat.app.ui.PrimaryButton
import dev.whenboat.app.ui.TextLink
import dev.whenboat.app.ui.WhenBoatIcons
import dev.whenboat.app.ui.fieldColors
import dev.whenboat.app.ui.rememberEngineLanguage
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ShareCard
import dev.whenboat.core.engine.ShareKind
import dev.whenboat.core.engine.SharedBoat
import dev.whenboat.core.engine.shareCard
import dev.whenboat.core.engine.shareMessage
import dev.whenboat.core.engine.tr
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** `Share`, at the end of the boat's row. */
@Composable
internal fun ShareButton(onClick: () -> Unit) {
    IconButton(onClick, Modifier.size(48.dp)) {
        Icon(
            WhenBoatIcons.Share,
            contentDescription = stringResource(R.string.share_button),
            tint = WB.colors.blue,
            modifier = Modifier.size(24.dp),
        )
    }
}

/** The size a picture starts from as it pops in. */
private const val SMALL = 0.92f

/** The sheet a rider shares a boat from: the picture, what it says, then the device's own share sheet or the link. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ShareBoatSheet(
    boat: SharedBoat,
    timeZone: String,
    clock: ClockFormat,
    reduceMotion: Boolean,
    now: () -> Long,
    /** The boat on the 3D Bay; null without 3D. */
    scene: suspend () -> Bitmap?,
    onClose: () -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = WB.colors.bg,
        contentColor = WB.colors.ink,
    ) {
        ShareBoatContent(boat, timeZone, clock, reduceMotion, now, scene)
    }
}

/** The picture of a card as it is being made: drawn, then saved for another app to read. */
private sealed interface Made {
    data object Drawing : Made

    data object Failed : Made

    data class Ready(
        val picture: Bitmap,
        val file: Uri,
    ) : Made
}

@Composable
internal fun ShareBoatContent(
    reported: SharedBoat,
    timeZone: String,
    clock: ClockFormat,
    reduceMotion: Boolean,
    now: () -> Long,
    scene: suspend () -> Bitmap?,
) {
    val context = LocalContext.current
    val lang = rememberEngineLanguage()
    val boat = stillToCome(reported, now)
    var picked by remember(reported) { mutableStateOf(ShareKind.ARRIVAL) }
    val kind = if (boat.arrival != null) picked else ShareKind.BOAT
    val card =
        remember(boat, kind, timeZone, clock, lang) { shareCard(boat, kind, timeZone, clock, BuildConfig.BOARD_ORIGIN, lang) } ?: return
    // Drawn once: both kinds have the same view.
    var still by remember(reported) { mutableStateOf<Result<Bitmap?>?>(null) }
    var made by remember(reported) { mutableStateOf<Made>(Made.Drawing) }
    // The rider's own caption stays when what's shared changes.
    var edited by rememberSaveable(reported.name) { mutableStateOf<String?>(null) }
    val caption = edited ?: card.text
    LaunchedEffect(card) {
        made = Made.Drawing
        val behind = still ?: attempt { scene() }.also { still = it }
        made = make(context, card, boat.name, behind.getOrNull())
    }
    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = Space.gutter)
            .navigationBarsPadding()
            .imePadding()
            .padding(bottom = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            stringResource(R.string.share_title, boat.name),
            Modifier.fillMaxWidth().semantics { heading() },
            style = WB.type.stopName,
            color = WB.colors.ink,
        )
        if (boat.arrival != null) {
            val what = stringResource(R.string.share_what)
            Column(Modifier.fillMaxWidth().selectableGroup().semantics { contentDescription = what }) {
                Choice(stringResource(R.string.share_arrival), kind == ShareKind.ARRIVAL) { picked = ShareKind.ARRIVAL }
                Choice(stringResource(R.string.share_boat), kind == ShareKind.BOAT) { picked = ShareKind.BOAT }
            }
        }
        Picture(card, made, reduceMotion)
        Caption(caption, card.url) { edited = it }
        PrimaryButton(stringResource(R.string.share_button), {
            handOver(context, card, caption, (made as? Made.Ready)?.file)
        }, enabled = made != Made.Drawing)
        Copies(card.url, shareMessage(caption, card.url))
        Text(stringResource(R.string.share_picture_only), style = WB.type.footnote, color = WB.colors.ink2)
    }
}

/** The words that go with the picture, for the rider to edit, over the link that follows them. */
@Composable
private fun Caption(
    caption: String,
    url: String,
    onEdit: (String) -> Unit,
) {
    OutlinedTextField(
        value = caption,
        onValueChange = onEdit,
        label = { Text(stringResource(R.string.share_caption)) },
        supportingText = { Text(url.substringAfter("://").substringBefore('?')) },
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        maxLines = 5,
        modifier = Modifier.fillMaxWidth(),
        colors = fieldColors(),
    )
}

/** Copies the link, or the whole message for an app that takes only a picture. */
@Composable
private fun Copies(
    url: String,
    message: String,
) {
    val context = LocalContext.current
    var copied by remember(url, message) { mutableStateOf<String?>(null) }

    @Composable
    fun link(
        words: String,
        label: Int,
        done: Int,
    ) = TextLink(stringResource(if (copied == words) done else label), {
        copy(context, words)
        copied = words
    }, Modifier.semantics { liveRegion = LiveRegionMode.Polite })
    FlowRow(horizontalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterHorizontally), modifier = Modifier.fillMaxWidth()) {
        link(url, R.string.share_copy, R.string.share_copied)
        link(message, R.string.share_copy_caption, R.string.share_caption_copied)
    }
}

@Composable
private fun Picture(
    card: ShareCard,
    made: Made,
    reduceMotion: Boolean,
) {
    val ready = made as? Made.Ready
    val shown = remember { Animatable(0f) }
    LaunchedEffect(ready) {
        when {
            ready == null || reduceMotion -> shown.snapTo(if (ready == null) 0f else 1f)
            else -> shown.animateTo(1f, spring(Spring.DampingRatioLowBouncy, Spring.StiffnessMediumLow))
        }
    }
    Box(
        Modifier
            .widthIn(max = 220.dp)
            .fillMaxWidth()
            .aspectRatio(BoatPicture.WIDTH.toFloat() / BoatPicture.HEIGHT)
            .background(WB.colors.panel, RoundedCornerShape(16.dp)),
        contentAlignment = Alignment.Center,
    ) {
        if (ready != null) {
            Image(
                remember(ready) { ready.picture.asImageBitmap() },
                contentDescription =
                    listOf(
                        card.lead,
                        listOfNotNull(card.value, card.period).joinToString(" "),
                        card.detail,
                    ).joinToString(tr(rememberEngineLanguage(), "punct.spokenSeparator")),
                modifier =
                    Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            alpha = shown.value.coerceIn(0f, 1f)
                            val size = SMALL + (1 - SMALL) * shown.value
                            scaleX = size
                            scaleY = size
                        }.clip(RoundedCornerShape(16.dp)),
            )
        } else {
            Text(
                stringResource(if (made == Made.Failed) R.string.share_failed else R.string.share_drawing),
                Modifier.padding(24.dp).semantics { liveRegion = LiveRegionMode.Polite },
                style = WB.type.note.copy(textAlign = TextAlign.Center),
                color = WB.colors.ink2,
            )
        }
    }
}

/** Flow: docs/flows/share-a-boat.md#draw-the-boat-where-it-is */
private suspend fun make(
    context: Context,
    card: ShareCard,
    name: String,
    scene: Bitmap?,
): Made =
    attempt {
        val picture = withContext(Dispatchers.Default) { BoatPicture.paint(context, card, name, scene) }
        Made.Ready(picture, savePicture(context, name, picture))
    }.getOrDefault(Made.Failed)

/** [runCatching], except that a sheet that closes still stops the work. */
private suspend fun <T> attempt(work: suspend () -> T): Result<T> =
    runCatching { work() }.onFailure { if (it is CancellationException) throw it }
