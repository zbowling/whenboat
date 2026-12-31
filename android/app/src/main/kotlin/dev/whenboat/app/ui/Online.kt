package dev.whenboat.app.ui

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.flowOf

/**
 * Whether the phone has a connection: as it is, then at each change. It asks nothing of the network.
 *
 * Rules: docs/flows/timetable-data.md.
 */
internal fun Context.online(): Flow<Boolean> {
    val manager = getSystemService(ConnectivityManager::class.java) ?: return flowOf(true)
    return callbackFlow {
        trySend(manager.activeNetwork != null)
        val watch =
            object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    trySend(true)
                }

                override fun onLost(network: Network) {
                    trySend(false)
                }
            }
        manager.registerDefaultNetworkCallback(watch)
        awaitClose { manager.unregisterNetworkCallback(watch) }
    }
}

/** [online] while this is on screen: the pin's map needs a connection. */
@Composable
internal fun rememberOnline(): Boolean {
    val context = LocalContext.current
    val manager = context.getSystemService(ConnectivityManager::class.java)
    val online by produceState(manager == null || manager.activeNetwork != null, context) { context.online().collect { value = it } }
    return online
}
