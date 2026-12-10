// A commute direction's plan for the surfaces that plan from the commute alone
// (the routine heads-up): the same plan the main screen, the widget and the
// tile get from resolveRoute, driver defaults included.
package dev.whenboat.app.ui

import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.settings.CommuteSettings
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.Plan

/**
 * [direction]'s plan of this commute, with its from-terminal's boarding-line
 * windows (docs/domain/travel-time.md, "Driver defaults"; a note, never
 * minutes): the morning leaves from home, the evening from work.
 */
fun CommuteSettings.plan(
    direction: Direction,
    driver: DriverDefaults,
    timeZone: String,
): Plan {
    val morning = direction == Direction.Morning
    return window(direction).plan(if (morning) "home" else "work", driver.line(if (morning) home else work, timeZone))
}
