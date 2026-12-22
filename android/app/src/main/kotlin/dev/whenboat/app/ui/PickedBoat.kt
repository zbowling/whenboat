// The boats the main screen's panel shows in place of the next one.
package dev.whenboat.app.ui

import dev.whenboat.app.reminders.ArmedReminder

/** A boat picked for the main screen's panel, and the trip it was picked on: it counts on that trip only. */
data class PickedBoat(
    val from: String,
    val to: String,
    val sailingId: String,
) {
    /** The picked sailing while [route] is the trip it was picked on. */
    fun on(route: RouteContext): String? = sailingId.takeIf { route.from.id == from && route.to.id == to }
}

/**
 * The boat of a leave alert that has sounded stays in the panel past its leave
 * time, until it leaves or the rider goes back to the next boat ([released],
 * the reminders' keys). The engine drops one that has left or can't be reached.
 *
 * Flow: docs/flows/answer.md#the-boat-of-a-leave-alert
 */
fun heldBoats(
    reminders: List<ArmedReminder>,
    released: Set<String>,
): List<PickedBoat> =
    reminders
        .filter { it.sounded && it.key !in released }
        .sortedByDescending { it.fireAt }
        .map { PickedBoat(it.fromId, it.toId, it.sailingId) }
