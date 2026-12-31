// The button in Live boats that opens the tabletop Bay on a Quest, at the picked boat.
// Rules: docs/design/studies/bay/README.md.
package dev.whenboat.app.bay

import android.content.Context
import android.content.Intent
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.LifecycleResumeEffect
import dev.whenboat.app.R

private const val BOAT_ID = "dev.whenboat.app.bay.BOAT_ID"

internal fun bayIntent(
    context: Context,
    picked: String?,
) = Intent(context, BayActivity::class.java).apply {
    action = Intent.ACTION_MAIN
    addCategory("com.oculus.intent.category.VR")
    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    putExtra(BOAT_ID, picked)
}

internal fun Intent.pickedBoat(): String? = getStringExtra(BOAT_ID)

@Composable
fun BayAction(
    picked: String?,
    requester: FocusRequester,
) {
    val context = LocalContext.current
    var returning by rememberSaveable { mutableStateOf(false) }
    LifecycleResumeEffect(Unit) {
        if (returning) {
            returning = false
            requester.requestFocus()
        }
        onPauseOrDispose {}
    }
    TextButton(
        modifier = Modifier.focusRequester(requester),
        onClick = {
            returning = true
            context.startActivity(bayIntent(context, picked))
        },
    ) {
        Text(stringResource(R.string.bay_open, stringResource(R.string.live_title)))
    }
}
