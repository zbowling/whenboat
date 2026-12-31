// The sheet after an update (docs/flows/welcome.md): one new thing, at the
// bottom of the main screen with the answer still in view above it.
package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.ui.theme.MAX_COLUMN
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.welcomeText

/** [rows]: the routes to pin; none for Woodstock, whose sheet offers the shuttle's alerts. */
@Composable
internal fun NewsSheet(
    rows: List<FerryRow>,
    alerts: Boolean,
    actions: WelcomeActions,
    /** At most this tall, so the countdown stays in view. */
    tallest: Dp,
    modifier: Modifier = Modifier,
) {
    val lang = rememberEngineLanguage()
    val title = welcomeText(lang, if (rows.isEmpty()) "news.shuttle" else "news.pin")
    val body =
        when {
            rows.isEmpty() -> "news.shuttleBody"
            alerts -> "news.pinBody"
            else -> "news.pinBodyNoAlerts"
        }
    val shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)
    var ids by rememberSaveable { mutableStateOf(emptyList<String>()) }
    Column(
        modifier
            .widthIn(max = MAX_COLUMN)
            .fillMaxWidth()
            .heightIn(max = tallest)
            .shadow(12.dp, shape)
            .clip(shape)
            .background(WB.colors.bg)
            .border(WB.shapes.hairline, WB.colors.rule, shape)
            .semantics { paneTitle = title }
            .verticalScroll(rememberScrollState())
            .padding(horizontal = Space.gutter)
            .padding(top = 20.dp, bottom = 8.dp),
    ) {
        Text(title, Modifier.semantics { heading() }, style = WB.type.lead, color = WB.colors.ink)
        Text(welcomeText(lang, body), Modifier.padding(top = 4.dp, bottom = 8.dp), style = WB.type.body, color = WB.colors.ink)
        if (rows.isEmpty()) {
            ShuttleAlertButtons(actions.onAlerts, actions.onSkip)
        } else {
            PinRows(rows, ids) { ids = it }
            Column(Modifier.padding(top = 12.dp)) {
                PinButtons(pickedPairs(rows, ids), alerts, actions.onFerries, actions.onSkip)
            }
        }
    }
}
