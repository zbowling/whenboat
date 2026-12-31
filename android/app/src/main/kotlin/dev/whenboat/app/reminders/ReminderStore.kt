// Keeps the armed reminders on this phone. They are left out of backup, because the alarms belong
// to the phone. Rules: docs/platforms/android.md.
package dev.whenboat.app.reminders

import androidx.datastore.core.CorruptionException
import androidx.datastore.core.DataStore
import androidx.datastore.core.DataStoreFactory
import androidx.datastore.core.Serializer
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import dev.whenboat.app.data.StoreJson
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.serialization.SerializationException
import java.io.File
import java.io.InputStream
import java.io.OutputStream

interface ReminderStore {
    val state: Flow<ReminderState>

    suspend fun current(): ReminderState

    suspend fun update(transform: (ReminderState) -> ReminderState): ReminderState
}

class InMemoryReminderStore(
    initial: ReminderState = ReminderState(),
) : ReminderStore {
    private val flow = MutableStateFlow(initial)
    override val state: Flow<ReminderState> = flow

    override suspend fun current() = flow.value

    override suspend fun update(transform: (ReminderState) -> ReminderState): ReminderState {
        flow.value = transform(flow.value)
        return flow.value
    }
}

/** Armed reminders on disk. Excluded from backup: alarms belong to this device. */
class DataStoreReminderStore(
    private val store: DataStore<ReminderState>,
) : ReminderStore {
    override val state: Flow<ReminderState> = store.data

    override suspend fun current() = store.data.first()

    override suspend fun update(transform: (ReminderState) -> ReminderState) = store.updateData(transform)

    private object Codec : Serializer<ReminderState> {
        override val defaultValue = ReminderState()

        override suspend fun readFrom(input: InputStream): ReminderState {
            val text = input.readBytes().decodeToString()
            if (text.isBlank()) return defaultValue
            return try {
                StoreJson.decodeFromString(ReminderState.serializer(), text)
            } catch (e: SerializationException) {
                throw CorruptionException("Unreadable reminders", e)
            }
        }

        override suspend fun writeTo(
            t: ReminderState,
            output: OutputStream,
        ) {
            output.write(StoreJson.encodeToString(ReminderState.serializer(), t).encodeToByteArray())
        }
    }

    companion object {
        fun create(
            file: File,
            scope: CoroutineScope,
        ) = DataStoreReminderStore(
            DataStoreFactory.create(
                serializer = Codec,
                corruptionHandler = ReplaceFileCorruptionHandler { ReminderState() },
                scope = scope,
                produceFile = { file },
            ),
        )
    }
}
