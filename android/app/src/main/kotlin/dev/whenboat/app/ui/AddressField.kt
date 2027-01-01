// The address field over the pin's map (docs/design/arrive-by.md "The address
// field"): suggestions while the rider types, and a pick puts the pin there.
package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import dev.whenboat.app.data.FoundPlace
import dev.whenboat.app.data.PlaceSearch
import dev.whenboat.app.data.SearchReply
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.tr
import kotlinx.coroutines.delay

private val FIELD_SHAPE = RoundedCornerShape(16.dp)
private val FIELD_WIDTH = 480.dp

/**
 * [moves]: how often the rider has moved the pin themselves, which ends the search. [onTyping]: the rider is in the
 * field, so the keyboard is up. [onNone]: there is no search here.
 */
@Composable
internal fun AddressField(
    ask: suspend (String) -> SearchReply,
    moves: Int,
    onTyping: (Boolean) -> Unit,
    onPick: (FoundPlace) -> Unit,
    onNone: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val lang = rememberEngineLanguage()
    val focus = LocalFocusManager.current
    // In memory only: saved state would keep what they typed on the device.
    var text by remember { mutableStateOf("") }
    // The text in the field is a place's name, or the rider chose a spot on the map instead: not a question.
    var picked by remember { mutableStateOf(false) }
    var reply by remember { mutableStateOf<SearchReply?>(null) }
    // The text the reply is about. A tap may take from an earlier text's list, the keyboard's Search may not.
    var answered by remember { mutableStateOf("") }
    LaunchedEffect(text, picked) {
        if (picked || text.isBlank() || text.trim().length < PlaceSearch.SHORTEST) {
            reply = null
            return@LaunchedEffect
        }
        delay(PlaceSearch.PAUSE_MS)
        // A letter more ends this effect, so a late answer is dropped.
        reply = ask(text.trimStart())
        answered = text
        if (reply == SearchReply.None) onNone()
    }
    LaunchedEffect(moves) { if (moves > 0) picked = true }
    val pick = { p: FoundPlace ->
        text = p.name
        picked = true
        focus.clearFocus()
        onPick(p)
    }
    val found = reply as? SearchReply.Found
    Column(modifier.widthIn(max = FIELD_WIDTH).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        val label = tr(lang, "ends.search")
        OutlinedTextField(
            value = text,
            onValueChange = {
                text = PlaceSearch.cut(it)
                picked = false
            },
            placeholder = { Text(label) },
            trailingIcon =
                if (text.isEmpty()) {
                    null
                } else {
                    {
                        IconButton({ text = "" }, Modifier.size(Space.target).testTag("clear-address")) {
                            Icon(WhenBoatIcons.Close, tr(lang, "ends.clearSearch"), tint = WB.colors.ink2)
                        }
                    }
                },
            singleLine = true,
            shape = FIELD_SHAPE,
            keyboardOptions =
                KeyboardOptions(
                    capitalization = KeyboardCapitalization.Words,
                    autoCorrectEnabled = false,
                    imeAction = ImeAction.Search,
                ),
            keyboardActions =
                KeyboardActions(onSearch = {
                    found
                        ?.places
                        ?.firstOrNull()
                        ?.takeIf { answered == text }
                        ?.let(pick)
                }),
            colors = fieldColors(),
            modifier =
                Modifier
                    .fillMaxWidth()
                    .background(WB.colors.bg, FIELD_SHAPE)
                    .onFocusChanged { onTyping(it.isFocused) }
                    .semantics { contentDescription = label }
                    .testTag("address"),
        )
        val note =
            when {
                reply == SearchReply.Down -> "ends.searchDown"
                found?.places?.isEmpty() == true -> "ends.noMatch"
                else -> null
            }
        if (note != null) {
            Panel {
                Text(
                    tr(lang, note),
                    Modifier.padding(14.dp).testTag("address-note").semantics { liveRegion = LiveRegionMode.Polite },
                    style = WB.type.zoneNote,
                    color = WB.colors.ink2,
                )
            }
        } else if (found != null) {
            Suggestions(found, pick)
        }
    }
}

@Composable
private fun Panel(content: @Composable ColumnScope.() -> Unit) =
    Column(
        Modifier
            .fillMaxWidth()
            .clip(FIELD_SHAPE)
            .background(WB.colors.bg)
            .border(1.dp, WB.colors.rule, FIELD_SHAPE),
        content = content,
    )

@Composable
private fun Suggestions(
    found: SearchReply.Found,
    onPick: (FoundPlace) -> Unit,
) = Panel {
    val lang = rememberEngineLanguage()
    val title = tr(lang, "ends.suggestions")
    // The credit under them always shows.
    Column(
        Modifier
            .weight(1f, fill = false)
            .verticalScroll(rememberScrollState())
            .semantics { contentDescription = title }
            .testTag("suggestions"),
    ) {
        found.places.forEachIndexed { i, p ->
            if (i > 0) Hairline()
            Column(
                Modifier
                    .fillMaxWidth()
                    .clickable(role = Role.Button) { onPick(p) }
                    .heightIn(min = Space.target)
                    .padding(horizontal = 14.dp, vertical = 8.dp)
                    .testTag("suggestion-$i"),
                verticalArrangement = Arrangement.Center,
            ) {
                Text(p.name, style = WB.type.next, color = WB.colors.ink)
                val near = if (p.kind == FoundPlace.Kind.Near) tr(lang, "ends.nearest") else ""
                val detail = listOf(near, p.detail).filter { it.isNotEmpty() }.joinToString(" · ")
                if (detail.isNotEmpty()) DotSeparatedText(detail, WB.type.zoneNote, WB.colors.ink2)
            }
        }
    }
    if (found.attribution.isNotEmpty()) {
        Hairline()
        Text(
            found.attribution,
            Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
            style = WB.type.footnote,
            color = WB.colors.ink2,
        )
    }
}
