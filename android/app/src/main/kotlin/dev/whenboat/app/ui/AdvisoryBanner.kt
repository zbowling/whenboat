// The advisory banner and "Notices for this route"
// (docs/domain/advisories.md, "Presentation"): the existing Notice style, one
// banner per view directly above the answer panel (and above the timetable's
// list). No surface, no new colour, no badge: NO_SERVICE differs only by its
// glyph's shape. Header and description are the author's words, verbatim;
// every other word comes from :core (advisoryLabels in the engine's language,
// the attribution, `1 other notice`). Never on widgets, the tile, the live update or
// notifications.
package dev.whenboat.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.AdvisoryGlyph
import dev.whenboat.core.engine.AdvisoryItem
import dev.whenboat.core.engine.advisoryLabels

/** The route rail's width: the glyph sits centred on the route line's dots, the text with the stop names. */
private val GLYPH_COLUMN = 18.dp
private val GLYPH_GAP = 12.dp

/**
 * ⓘ, or a circle with a slash for NO_SERVICE: the same size and colour,
 * centred on the first line. Only the slash carries meaning, so only it is labelled.
 */
@Composable
private fun Glyph(
    glyph: AdvisoryGlyph,
    modifier: Modifier = Modifier,
) {
    val style = WB.type.note
    val density = LocalDensity.current
    val size = maxOf(16.dp, with(density) { style.fontSize.toDp() } * 1.05f)
    val line = with(density) { style.lineHeight.toDp() }
    val noService = glyph == AdvisoryGlyph.NoService
    Icon(
        if (noService) WhenBoatIcons.NoService else WhenBoatIcons.Info,
        contentDescription = if (noService) advisoryLabels(rememberEngineLanguage()).noServiceGlyph else null,
        tint = WB.colors.blue,
        modifier = modifier.padding(top = ((line - size) / 2).coerceAtLeast(0.dp)).size(size),
    )
}

/** `Details` (when there is a link) and `N other notices` (when there is more than one), in `blue`. */
@Composable
private fun Links(
    url: String?,
    moreLabel: String?,
    actions: AdvisoryActions,
) {
    if (url == null && moreLabel == null) return
    // Each link keeps its whole 48 dp target in its own row. Laid out one text line tall (reaching into the
    // header and attribution), the attribution drawn after it would cover 10 dp of it, leaving TalkBack, Switch
    // Access and touch a 38 dp target that overlaps the header's own (A11Y-AND-01).
    Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
        url?.let { TextLink(advisoryLabels(rememberEngineLanguage()).moreLink, { actions.onOpenUrl(it) }, style = WB.type.remind) }
        moreLabel?.let { TextLink(it, actions.onOpenList, style = WB.type.remind) }
    }
}

@Composable
private fun DismissButton(
    key: String,
    actions: AdvisoryActions,
) {
    IconButton(onClick = { actions.onDismiss(key) }, modifier = Modifier.size(Space.target)) {
        Icon(
            WhenBoatIcons.Close,
            contentDescription = advisoryLabels(rememberEngineLanguage()).dismiss,
            tint = WB.colors.ink2,
            modifier = Modifier.size(20.dp),
        )
    }
}

/**
 * One notice for the viewed route: the glyph and the header sentence (a tap
 * opens the list), then `Details` and `N other notices`, then the quiet attribution,
 * with ✕ at the trailing edge.
 */
@Composable
fun AdvisoryBanner(
    ui: AdvisoryUi,
    gutter: Dp,
    actions: AdvisoryActions,
    modifier: Modifier = Modifier,
) {
    val item = ui.banner
    Row(modifier.padding(start = gutter, end = gutter - 12.dp).fillMaxWidth()) {
        Box(Modifier.width(GLYPH_COLUMN).padding(top = 12.dp), contentAlignment = Alignment.TopCenter) { Glyph(item.glyph) }
        Column(Modifier.weight(1f).padding(start = GLYPH_GAP, top = 12.dp)) {
            Text(
                item.header,
                Modifier.clickable(
                    role = Role.Button,
                    onClickLabel = advisoryLabels(rememberEngineLanguage()).listTitle,
                    onClick = actions.onOpenList,
                ),
                style = WB.type.note,
                color = WB.colors.ink,
            )
            Links(item.url, ui.moreLabel, actions)
            DotSeparatedText(
                item.attribution,
                style = WB.type.zoneNote,
                color = WB.colors.ink2,
                modifier = Modifier.padding(top = if (item.url == null && ui.moreLabel == null) 2.dp else 0.dp),
            )
        }
        DismissButton(item.dismissKey, actions)
    }
}

/** `Notices for this route`: every visible item in order, each with its header, description, `Details`, attribution and ✕. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AdvisoryListSheet(
    ui: AdvisoryUi,
    actions: AdvisoryActions,
    onClose: () -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = WB.colors.bg,
        contentColor = WB.colors.ink,
    ) {
        AdvisoryListContent(ui, actions)
    }
}

@Composable
fun AdvisoryListContent(
    ui: AdvisoryUi,
    actions: AdvisoryActions,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = Space.gutter)
            .navigationBarsPadding()
            .padding(bottom = 24.dp),
    ) {
        Text(
            advisoryLabels(rememberEngineLanguage()).listTitle,
            Modifier.semantics { heading() },
            style = WB.type.title,
            color = WB.colors.ink,
        )
        Text(
            ui.route,
            Modifier.padding(top = 4.dp, bottom = 14.dp).semantics { contentDescription = ui.routeSpoken },
            style = WB.type.note,
            color = WB.colors.ink2,
        )
        Hairline()
        ui.list.forEach { item ->
            ListItem(item, actions)
            Hairline()
        }
    }
}

@Composable
private fun ListItem(
    item: AdvisoryItem,
    actions: AdvisoryActions,
) {
    Row(Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 8.dp)) {
        Box(Modifier.padding(top = 12.dp)) { Glyph(item.glyph) }
        Column(Modifier.weight(1f).padding(start = 10.dp, top = 12.dp)) {
            Text(
                item.header,
                style = WB.type.note.copy(fontWeight = FontWeight.SemiBold),
                color = WB.colors.ink,
            )
            // The author's words, verbatim: line breaks in a description are kept.
            item.description?.let { Text(it, Modifier.padding(top = 4.dp), style = WB.type.note, color = WB.colors.ink) }
            Links(item.url, moreLabel = null, actions)
            DotSeparatedText(
                item.attribution,
                style = WB.type.zoneNote,
                color = WB.colors.ink2,
                modifier = Modifier.padding(top = if (item.url == null) 4.dp else 0.dp),
            )
        }
        // ✕ at the trailing edge, as on the banner (its 48 dp target reaches into the gutter).
        Box(Modifier.offset(x = 12.dp)) { DismissButton(item.dismissKey, actions) }
    }
}
