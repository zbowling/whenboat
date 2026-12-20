package dev.whenboat.app.bay

import android.content.Intent
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import dev.whenboat.app.R

@Composable
fun BayAction() {
    val context = LocalContext.current
    TextButton(onClick = {
        context.startActivity(
            Intent(context, BayActivity::class.java).apply {
                action = Intent.ACTION_MAIN
                addCategory("com.oculus.intent.category.VR")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            },
        )
    }) {
        Text(stringResource(R.string.bay_open, stringResource(R.string.live_title)))
    }
}
