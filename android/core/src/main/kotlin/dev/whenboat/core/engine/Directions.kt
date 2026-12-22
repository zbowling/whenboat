package dev.whenboat.core.engine

// Directions to the terminal (docs/design/directions.md): the point, the
// link each map app opens, and the words. Pure: no clock, no network, no
// locale (coordinates come from integer microdegrees, never a number
// formatter, so a German or Arabic default locale changes nothing). Pinned
// by service/fixtures/directions/cases.json; web/src/lib/engine/directions.ts
// is the reference.

/** Integer microdegrees, as in the travel table. */
data class DirectionsPoint(
    val latE6: Int,
    val lonE6: Int,
)

/** A terminal's access points from the travel table (`terminals[slug]`), each `[latE6, lonE6]`. */
data class DirectionsLayers(
    val walk: List<DirectionsPoint> = emptyList(),
    val drive: List<DirectionsPoint> = emptyList(),
    val bike: List<DirectionsPoint> = emptyList(),
)

enum class DirectionsApp(
    val wire: String,
) {
    AppleMaps("appleMaps"),
    AppleMapsWeb("appleMapsWeb"),
    GoogleMaps("googleMaps"),
    Waze("waze"),
    Geo("geo"),
    ;

    companion object {
        fun of(wire: String?): DirectionsApp? = entries.firstOrNull { it.wire == wire }
    }
}

enum class DirectionsMode(
    val wire: String,
) {
    Walking("walking"),
    Cycling("cycling"),
    Driving("driving"),
    Transit("transit"),
}

data class DirectionsLink(
    val app: DirectionsApp,
    /** Null for [DirectionsApp.Geo]: a pin carries no way of getting there. */
    val mode: DirectionsMode?,
    /** `37.795090,-122.279760`. */
    val coordinate: String,
    /** Null only for [DirectionsApp.AppleMaps]. */
    val url: String?,
    /** The Apple Maps item's name; null for every other app. */
    val name: String?,
)

object Directions {
    /**
     * Whether the main screen leaves the button out although the table has
     * FROM (directions/cases.json `hidden`): the fix is fresh, it gave no band
     * to FROM in the way the answer uses, and that way is walk, bike or drive
     * (an unknown id is walk). Custom time keeps the button.
     * Flow: docs/flows/directions.md#hide-it-when-theres-no-way
     */
    fun hidden(
        gettingThere: String,
        location: YouLocation,
        hereBand: Boolean,
    ): Boolean = location == YouLocation.Fresh && !hereBand && gettingThere != "other"

    /**
     * The neutral mode for a stored `gettingThere` id; a leftover `auto` or anything unknown walks.
     * Flow: docs/flows/directions.md#turn-the-way-into-a-travel-mode
     */
    fun mode(gettingThere: String): DirectionsMode =
        when (gettingThere) {
            "drive" -> DirectionsMode.Driving
            "bike" -> DirectionsMode.Cycling
            "other" -> DirectionsMode.Transit
            else -> DirectionsMode.Walking
        }

    /**
     * The destination: the first point of the first non-empty layer in the way's order. Null: no button.
     * Flow: docs/flows/directions.md#pick-the-gate
     */
    fun point(
        layers: DirectionsLayers?,
        gettingThere: String,
    ): DirectionsPoint? {
        if (layers == null) return null
        val order =
            when (gettingThere) {
                "drive" -> listOf(layers.drive, layers.walk, layers.bike)
                "bike" -> listOf(layers.bike, layers.walk, layers.drive)
                else -> listOf(layers.walk, layers.bike, layers.drive)
            }
        return order.firstOrNull { it.isNotEmpty() }?.first()
    }

    /** Microdegrees per degree, and the six decimals they make. */
    private const val E6 = 1_000_000L
    private const val DECIMALS = 6

    private fun degrees(e6: Int): String {
        val a = kotlin.math.abs(e6.toLong())
        val frac = (a % E6).toString().padStart(DECIMALS, '0')
        return (if (e6 < 0) "-" else "") + (a / E6).toString() + "." + frac
    }

    /** `{lat},{lon}` with exactly six decimals and an ASCII point, from integer arithmetic. */
    fun coordinate(
        latE6: Int,
        lonE6: Int,
    ): String = degrees(latE6) + "," + degrees(lonE6)

    private const val HEX = "0123456789ABCDEF"
    private const val BYTE = 0xFF
    private const val NIBBLE = 0xF
    private const val NIBBLE_BITS = 4

    /** RFC 3986's unreserved characters: the only ones a label keeps as they are. */
    private const val UNRESERVED = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"

    /** UTF-8 percent-encoding leaving only A–Z a–z 0–9 - . _ ~ (uppercase hex; a space is %20). */
    fun percentEncode(s: String): String {
        val out = StringBuilder()
        for (b in s.toByteArray(Charsets.UTF_8)) {
            val v = b.toInt() and BYTE
            val c = v.toChar()
            if (c in UNRESERVED) {
                out.append(c)
            } else {
                out.append('%').append(HEX[v shr NIBBLE_BITS]).append(HEX[v and NIBBLE])
            }
        }
        return out.toString()
    }

    private fun googleMode(mode: DirectionsMode) = if (mode == DirectionsMode.Cycling) "bicycling" else mode.wire

    /**
     * What a tap opens in [app], or null when the app can't route that way (Waze off Drive).
     * Flow: docs/flows/directions.md#build-the-link
     */
    fun link(
        app: DirectionsApp,
        gettingThere: String,
        point: DirectionsPoint,
        name: String,
    ): DirectionsLink? {
        val m = mode(gettingThere)
        val text = coordinate(point.latE6, point.lonE6)
        val encoded = degrees(point.latE6) + "%2C" + degrees(point.lonE6)
        return when (app) {
            DirectionsApp.AppleMaps -> {
                DirectionsLink(app, m, text, null, name)
            }

            DirectionsApp.AppleMapsWeb -> {
                DirectionsLink(app, m, text, "https://maps.apple.com/directions?destination=$encoded&mode=${m.wire}", null)
            }

            DirectionsApp.GoogleMaps -> {
                DirectionsLink(
                    app,
                    m,
                    text,
                    "https://www.google.com/maps/dir/?api=1&destination=$encoded&travelmode=${googleMode(m)}",
                    null,
                )
            }

            DirectionsApp.Waze -> {
                if (m == DirectionsMode.Driving) {
                    DirectionsLink(app, m, text, "https://waze.com/ul?ll=$encoded&navigate=yes", null)
                } else {
                    null
                }
            }

            DirectionsApp.Geo -> {
                DirectionsLink(app, null, text, "geo:0,0?q=$text(${percentEncode(name)})", null)
            }
        }
    }

    /** The app's name in [lang]; null for a `geo` pin (whatever map app the system picks). */
    fun appName(
        app: DirectionsApp,
        lang: String = "en",
    ): String? =
        when (app) {
            DirectionsApp.AppleMaps, DirectionsApp.AppleMapsWeb -> tr(lang, "directions.app.appleMaps")
            DirectionsApp.GoogleMaps -> tr(lang, "directions.app.googleMaps")
            DirectionsApp.Waze -> tr(lang, "directions.app.waze")
            DirectionsApp.Geo -> null
        }

    /** The button's accessibility label and hint: `Directions to {terminal}`, `Opens {app}` or `Choose a map app`. */
    fun words(
        terminal: String,
        app: DirectionsApp?,
        lang: String = "en",
    ): DirectionsWords {
        val name = app?.let { appName(it, lang) }
        return DirectionsWords(
            label = tr(lang, "directions.label", "terminal" to terminal),
            hint = if (name != null) tr(lang, "directions.hint.opens", "app" to name) else tr(lang, "directions.hint.choose"),
        )
    }
}

data class DirectionsWords(
    val label: String,
    val hint: String,
)
