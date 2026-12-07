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

    /** Back to defaults, except the rider's choice about anonymous route counts (opt-in; a reset never opts anyone in). */
    suspend fun reset() {
        store.updateData { AppSettings.fresh().copy(telemetryEnabled = it.telemetryEnabled) }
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
