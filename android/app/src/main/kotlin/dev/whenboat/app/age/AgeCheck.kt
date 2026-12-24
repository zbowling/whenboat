// The rider's age group (docs/flows/age.md), from the store's answer. In
// memory only: never saved, logged or sent.
package dev.whenboat.app.age

import androidx.activity.compose.LocalActivity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import dev.whenboat.core.engine.AgeAnswer
import dev.whenboat.core.engine.AgeGroup
import dev.whenboat.core.engine.ageGroup
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

class AgeCheck {
    private val current = MutableStateFlow(AgeGroup.Unanswered)
    val group: StateFlow<AgeGroup> = current.asStateFlow()

    /**
     * [answer] returns null where the store doesn't share an age by itself.
     * Asked once per app start, and again while the store can't be reached.
     */
    suspend fun ask(answer: suspend () -> AgeAnswer?) {
        if (current.value != AgeGroup.Unanswered) return
        val group = ageGroup(answer() ?: AgeAnswer.NotShared)
        // Two windows can ask at once: the first answer stays.
        current.compareAndSet(AgeGroup.Unanswered, group)
    }
}

/** Asks the store for the age range when the app comes forward. */
@Composable
fun AgeCheckPrompt(age: AgeCheck) {
    val activity = LocalActivity.current ?: return
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(age, lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { age.ask { StoreAge.ask(activity) } }
    }
}
