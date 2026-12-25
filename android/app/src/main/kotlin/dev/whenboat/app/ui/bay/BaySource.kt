package dev.whenboat.app.ui.bay

import android.content.Context
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.data.asset
import dev.whenboat.app.data.savingData
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.io.File

/** Where the 3D map's models come from: the app's assets and what it has downloaded (docs/domain/content-packs.md). */
internal class BaySource(
    private val context: Context,
    private val api: WhenBoatApi,
    /** Outlives the screen, so leaving the tab doesn't end a download. */
    private val scope: CoroutineScope,
) {
    private val store = BayStore({ context.asset("bay/$it") }, File(context.cacheDir, "bay"))

    fun load(): BayModels? = store.load()

    /** Looks for a newer pack in the background. It is drawn the next time the app starts. */
    fun check(current: BayPack) {
        scope.launch(Dispatchers.IO) { if (!context.savingData()) store.update(current, api::bytes) }
    }
}
