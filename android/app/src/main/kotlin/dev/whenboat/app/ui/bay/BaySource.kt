package dev.whenboat.app.ui.bay

import android.content.Context
import android.net.ConnectivityManager
import dev.whenboat.app.data.WhenBoatApi
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.io.File
import java.io.IOException

/** Where the 3D map's models come from: the app's assets and what it has downloaded (docs/domain/content-packs.md). */
internal class BaySource(
    private val context: Context,
    private val api: WhenBoatApi,
    /** Outlives the screen, so leaving the tab doesn't end a download. */
    private val scope: CoroutineScope,
) {
    private val store =
        BayStore(
            bundled = { name ->
                try {
                    context.assets.open("bay/$name").use { it.readBytes() }
                } catch (_: IOException) {
                    null
                }
            },
            saved = File(context.cacheDir, "bay"),
        )

    fun load(): BayModels? = store.load()

    /** Looks for a newer pack in the background. It is drawn the next time the app starts. */
    fun check(current: BayPack) {
        scope.launch(Dispatchers.IO) { if (!savingData()) store.update(current, api::bytes) }
    }

    /** Data Saver is on and the network counts every byte. */
    private fun savingData(): Boolean {
        val network = context.getSystemService(ConnectivityManager::class.java) ?: return false
        return network.isActiveNetworkMetered &&
            network.restrictBackgroundStatus == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED
    }
}
