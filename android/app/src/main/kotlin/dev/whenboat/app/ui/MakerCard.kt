// Settings' card on who makes WhenBoat, with the author's photo. It stands
// apart from About's small print, in WhenBoat and Woodstock alike.
// Rules: docs/design/components.md.
package dev.whenboat.app.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.WB

private const val AUTHOR_URL = "https://zacbowling.com"
private const val AUTHOR_SITE = "zacbowling.com"

/** From this font scale the photo sits above the words, so they keep the card's width. */
private const val STACK_FROM = 1.5f

@Composable
internal fun MakerCard() {
    val card =
        Modifier
            .padding(top = 32.dp)
            .fillMaxWidth()
            .border(1.dp, WB.colors.rule, RoundedCornerShape(16.dp))
            .padding(start = 16.dp, top = 16.dp, end = 16.dp, bottom = 4.dp)
    if (LocalDensity.current.fontScale >= STACK_FROM) {
        Column(card, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Photo()
            Words()
        }
    } else {
        Row(card, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Photo()
            Words(Modifier.weight(1f))
        }
    }
}

@Composable
private fun Photo() {
    Image(painterResource(R.drawable.author), contentDescription = null, modifier = Modifier.size(64.dp).clip(CircleShape))
}

@Composable
private fun Words(modifier: Modifier = Modifier) {
    val uri = LocalUriHandler.current
    Column(modifier) {
        Text(
            stringResource(R.string.maker),
            style = WB.type.body.copy(fontWeight = FontWeight.SemiBold),
            color = WB.colors.ink,
        )
        Text(stringResource(R.string.maker_facts), Modifier.padding(top = 4.dp), style = WB.type.zoneNote, color = WB.colors.ink2)
        Row(
            Modifier.heightIn(min = 48.dp).clickable(role = Role.Button) { runCatching { uri.openUri(AUTHOR_URL) } },
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(AUTHOR_SITE, style = WB.type.body, color = WB.colors.blue)
            Icon(WhenBoatIcons.External, contentDescription = null, tint = WB.colors.ink2, modifier = Modifier.size(20.dp))
        }
    }
}
