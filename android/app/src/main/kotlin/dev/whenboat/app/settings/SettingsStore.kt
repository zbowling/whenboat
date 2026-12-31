// Reads, changes and resets the rider's saved settings. Rules: docs/platforms/android.md.
package dev.whenboat.app.settings

import androidx.datastore.core.DataStore
import androidx.datastore.core.DataStoreFactory
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import java.io.File

class SettingsStore(
    private val store: DataStore<AppSettings>,
) {
    val data: Flow<AppSettings> = store.data

    suspend fun current(): AppSettings = store.data.first()

    suspend fun update(transform: (AppSettings) -> AppSettings): AppSettings = store.updateData(transform)

    /** Back to defaults. What a rider can share is off by default, so a reset never opts anyone in. */
    suspend fun reset() {
        store.updateData { AppSettings.fresh() }
    }

    companion object {
        fun create(
            file: File,
            scope: CoroutineScope,
        ): SettingsStore =
            SettingsStore(
                DataStoreFactory.create(
                    serializer = SettingsSerializer,
                    corruptionHandler = ReplaceFileCorruptionHandler { AppSettings.fresh() },
                    scope = scope,
                    produceFile = { file },
                ),
            )
    }
}
