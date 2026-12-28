package dev.whenboat.app.ui

import android.net.ConnectivityManager
import android.net.Network
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext

/** Whether the phone has a connection, while this is on screen: the pin's map needs one. It asks nothing of the network. */
@Composable
internal fun rememberOnline(): Boolean {
    val manager = LocalContext.current.getSystemService(ConnectivityManager::class.java) ?: return true
    var online by remember { mutableStateOf(manager.activeNetwork != null) }
    DisposableEffect(manager) {
        val watch =
            object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    online = true
                }

                override fun onLost(network: Network) {
                    online = false
                }
            }
        manager.registerDefaultNetworkCallback(watch, Handler(Looper.getMainLooper()))
        onDispose { manager.unregisterNetworkCallback(watch) }
    }
    return online
}
