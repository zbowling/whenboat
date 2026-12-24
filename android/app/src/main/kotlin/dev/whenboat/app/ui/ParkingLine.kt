// The parking line under the answer (docs/flows/parking.md): one line for a
// rider who drives to the terminal, its details on a tap. The words are
// `:core` parkingText. It never changes the answer, a row or a leave alert.
package dev.whenboat.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.collapse
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.gettingThereFrom
import dev.whenboat.app.settings.typedTime
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.Answer
import dev.whenboat.core.engine.ParkingText
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.parkingLabels
import dev.whenboat.core.engine.parkingText
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.usualTakesLine
import java.time.Duration
import java.time.Instant

/** Whether the rider drives to [id], by what they chose or typed for it. */
internal fun AppSettings.drivesTo(id: String): Boolean {
    val time = typedTime(id)
    return usualTakesLine(
        UsualSource.Typed,
        mode = null,
        gettingThere = gettingThereFrom(id),
        ownTime = time?.ownTime == true,
        drove = time?.drove == true,
    )
}

/**
 * The line for the boat on the panel, or null: the rider doesn't drive to its
 * terminal, no lot is listed there, or the service doesn't list parking.
 *
 * Flow: docs/flows/parking.md#show-it-only-to-a-rider-who-drives
 */
internal fun parkingLine(
    inputs: UiInputs,
    route: RouteContext,
    answer: Answer,
): ParkingText? {
    val from = route.from.id
    val listed =
        inputs.snapshot.manifest
            ?.links
            ?.parking != null
    val saved = inputs.parking?.takeIf { listed && inputs.settings.drivesTo(from) }
    val doc = saved?.doc
    val boat = answer.primary?.sailing
    if (doc == null || boat == null) return null
    val before = route.plan.marginMinutes + (inputs.driver.parking(from) ?: 0)
    return parkingText(
        doc,
        from,
        at = maxOf(inputs.now, parseInstant(boat.scheduledDeparture) - Duration.ofMinutes(before.toLong())),
        now = inputs.now,
        fetchedAt = Instant.ofEpochMilli(saved.fetchedAt),
        clock = inputs.clock,
        lang = inputs.lang,
    )
}

private const val CHEVRON_DOWN = 90f
private const val CHEVRON_UP = -90f

@Composable
internal fun ParkingLine(
    text: ParkingText,
    gutter: Dp,
    modifier: Modifier = Modifier,
) {
    var open by rememberSaveable { mutableStateOf(false) }
    val demo = stringResource(R.string.demo_marker_short).takeIf { text.demo }
    val heard = listOfNotNull(text.spoken, demo).joinToString(", ")
    Column(modifier.padding(horizontal = gutter).padding(top = 12.dp)) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = Space.target)
                .clickable(role = Role.Button) { open = !open }
                .semantics {
                    contentDescription = heard
                    if (open) {
                        collapse {
                            open = false
                            true
                        }
                    } else {
                        expand {
                            open = true
                            true
                        }
                    }
                }.padding(vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f).clearAndSetSemantics {}) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                    Text(text.title.keepNumbersWhole(), style = WB.type.note.copy(fontWeight = FontWeight.Bold), color = WB.colors.ink)
                    demo?.let { Text(it, style = WB.type.footnote.copy(fontWeight = FontWeight.Bold), color = WB.colors.ink2) }
                }
                text.detail?.let { Text(it.keepNumbersWhole(), style = WB.type.footnote, color = WB.colors.ink2) }
            }
            Icon(
                WhenBoatIcons.Chevron,
                contentDescription = null,
                tint = WB.colors.blue,
                modifier = Modifier.size(18.dp).rotate(if (open) CHEVRON_UP else CHEVRON_DOWN),
            )
        }
        if (open) Facts(text)
        HorizontalDivider(color = WB.colors.rule)
    }
}

/** The details: price, how to pay, spaces, how full, and the source, a link to its page. */
@Composable
private fun Facts(text: ParkingText) {
    val labels = parkingLabels(rememberEngineLanguage())
    val uri = LocalUriHandler.current
    Column(Modifier.padding(top = 4.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Fact(labels.price, text.facts.price)
        if (text.facts.pay.isNotEmpty()) Fact(labels.pay, text.facts.pay)
        Fact(labels.spaces, text.facts.spaces)
        Fact(labels.full, text.facts.full)
        Column {
            Text(labels.source, style = WB.type.footnote, color = WB.colors.ink2)
            // No browser, no harm.
            text.facts.source.forEach { TextLink(it, { runCatching { uri.openUri(text.facts.sourceUrl) } }, style = WB.type.note) }
        }
    }
}

@Composable
private fun Fact(
    label: String,
    lines: List<String>,
) {
    Column(Modifier.semantics(mergeDescendants = true) {}) {
        Text(label, style = WB.type.footnote, color = WB.colors.ink2)
        lines.forEach { Text(it.keepNumbersWhole(), style = WB.type.note, color = WB.colors.ink) }
    }
}
