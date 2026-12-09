package dev.whenboat.app.ui

import android.content.res.Resources
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import dev.whenboat.app.R
import dev.whenboat.app.locale.currentEngineLanguage
import dev.whenboat.app.locale.engineLanguage

/**
 * The app's own words that pure models (`*Model.kt`, `WidgetUiState.kt`)
 * need, where there is no Context: never the engine's, which stay verbatim.
 * The defaults are `res/values/strings.xml`'s English (`ChromeWordsTest`
 * keeps them equal); [from] reads the app's resources, so its language.
 * Surfaces build [UiInputs] with `ChromeWords.from(context.resources)`.
 */
data class ChromeWords(
    val pickTerminal: String = "Pick your terminal",
    val pickTerminalDetail: String = "Tap to choose where you catch the boat",
    val setUpCommute: String = "Set up your commute",
    val setUpCommuteDetail: String = "Tap to pick your usual ferry",
    val noTimetable: String = "No timetable yet",
    val noTimetableDetail: String = "Open the app to download it",
    val demoMarker: String = "Demo timetable",
    /** The medium widget's `FROM` over the terminal. */
    val widgetFrom: String = "FROM",
    /** `to %1$s`: the widget's line under `5:20 ferry`. */
    val toDestination: String = "to %1\$s",
    val today: String = "Today",
    val tomorrow: String = "Tomorrow",
    val yesterday: String = "Yesterday",
    val reminderOnTime: String = "reminder set for %1\$s",
    val reminderAbout: String = "reminder set for about %1\$s",
    val reminderNotificationsOff: String = "reminder set for %1\$s, but notifications are off",
    val reminderRestricted: String = "reminder set for %1\$s, but battery use is restricted",
    /** TalkBack's route: `From Ferry Building to Alameda Seaplane`. */
    val routeSpoken: String = "From %1\$s to %2\$s",
    /** With the journey line's spoken FROM: `You are …, Ferry Building, to Alameda Seaplane`. */
    val routeSpokenFrom: String = "%1\$s, to %2\$s",
    /** Woodstock's dock route, whose names hold commas: `From Alameda Landing, Alameda Bohol Circle Dock, to …`. */
    val dockRouteSpoken: String = "From %1\$s, to %2\$s",
    /** TalkBack's fresh estimate after a timetable row's words: `estimated 5:25 PM`. */
    val estimatedSpoken: String = "estimated %1\$s",
    /** An advisory's operator when the manifest doesn't name exactly one (web ui-string `advisory.operator`). */
    val operator: String = "Operator",
    /** For a flavor's own words (Woodstock's direction labels); null in plain JVM tests. */
    val resources: Resources? = null,
    /** The engine language of these words, for a time's article (`{time|art}`, [withTimeArticle]). */
    val lang: String = "en",
) {
    fun to(destination: String): String = toDestination.format(destination)

    fun estimated(time: String): String = estimatedSpoken.format(time)

    companion object {
        val English = ChromeWords()

        fun from(res: Resources): ChromeWords =
            ChromeWords(
                pickTerminal = res.getString(R.string.widget_pick_terminal),
                pickTerminalDetail = res.getString(R.string.widget_pick_terminal_detail),
                setUpCommute = res.getString(R.string.widget_set_up_commute),
                setUpCommuteDetail = res.getString(R.string.widget_set_up_commute_detail),
                noTimetable = res.getString(R.string.no_data_title),
                noTimetableDetail = res.getString(R.string.widget_no_data_detail),
                demoMarker = res.getString(R.string.demo_marker),
                widgetFrom = res.getString(R.string.widget_from),
                toDestination = res.getString(R.string.widget_to),
                today = res.getString(R.string.today),
                tomorrow = res.getString(R.string.tomorrow),
                yesterday = res.getString(R.string.trip_row_yesterday),
                reminderOnTime = res.getString(R.string.spoken_reminder_on_time),
                reminderAbout = res.getString(R.string.spoken_reminder_about),
                reminderNotificationsOff = res.getString(R.string.spoken_reminder_notifications_off),
                reminderRestricted = res.getString(R.string.spoken_reminder_restricted),
                routeSpoken = res.getString(R.string.route_spoken),
                routeSpokenFrom = res.getString(R.string.route_spoken_from),
                dockRouteSpoken = res.getString(R.string.dock_route_spoken),
                estimatedSpoken = res.getString(R.string.timetable_estimated_spoken),
                operator = res.getString(R.string.advisory_operator),
                resources = res,
                lang = engineLanguage(res.configuration.locales.let { l -> (0 until l.size()).map { l[it] } }),
            )
    }
}

/**
 * The engine's language for the screen (`locale/AppLanguage.kt`
 * [currentEngineLanguage]), again when the configuration changes.
 */
@Composable
fun rememberEngineLanguage(): String {
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    return remember(configuration) { currentEngineLanguage(context) }
}

/** [ChromeWords] in the screen's language, again when the configuration changes. */
@Composable
fun rememberChromeWords(): ChromeWords {
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    return remember(context, configuration) { ChromeWords.from(context.resources) }
}
