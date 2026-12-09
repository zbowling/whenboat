// Directions to the terminal (docs/design/directions.md, "Android"): the
// main screen's one quiet button, for the FROM terminal of the trip on
// screen. Pure: the point is the travel table's (data/DriverDefaults.kt),
// every link and word is :core Directions's, and nothing here knows about
// intents (ui/OpenDirections.kt starts them).
package dev.whenboat.app.ui

import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.core.engine.Directions
import dev.whenboat.core.engine.DirectionsApp
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.tr

/**
 * What a tap opens and how TalkBack names it. [googleMaps] goes first to a
 * non-browser app and last to a browser; [geo] is the pin any maps app
 * takes in between. Nothing is stored and nothing goes to WhenBoat.
 */
data class DirectionsUi(
    /** `Directions to San Francisco Ferry Building`: the button's contentDescription. */
    val label: String,
    /** `open a map app`: the click action TalkBack says after "Double-tap to". */
    val action: String,
    /** `https://www.google.com/maps/dir/?api=1&destination=…&travelmode=…`. */
    val googleMaps: String,
    /** `geo:0,0?q=37.795090,-122.393570(San%20Francisco%20Ferry%20Building)`. */
    val geo: String,
)

/**
 * The button for FROM ([fromId], named [fromName]) in the way the rider
 * gets there ([gettingThere]: FROM's way as the mode row shows it,
 * `AppSettings.shownGettingThere`; an unknown id walks), or null when the travel table has no point for FROM
 * (none loaded yet, a terminal newer than the table): then there is no
 * button, and nothing says why.
 */
fun directionsUi(
    driver: DriverDefaults,
    fromId: String,
    fromName: String,
    gettingThere: String,
    lang: String = ENGLISH,
): DirectionsUi? {
    val point = Directions.point(driver.directions(fromId), gettingThere) ?: return null
    // Google Maps and the geo: pin route every way, so both links always exist for a point.
    val google = Directions.link(DirectionsApp.GoogleMaps, gettingThere, point, fromName)?.url
    val geo = Directions.link(DirectionsApp.Geo, gettingThere, point, fromName)?.url
    return if (google == null || geo == null) {
        null
    } else {
        DirectionsUi(
            label = Directions.words(fromName, null, lang).label,
            action = tr(lang, "directions.hint.mapApp"),
            googleMaps = google,
            geo = geo,
        )
    }
}
