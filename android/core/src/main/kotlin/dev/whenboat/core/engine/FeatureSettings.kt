package dev.whenboat.core.engine

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.intOrNull

/**
 * What an app pack can switch off or tune (docs/domain/content-packs.md; service/fixtures/content/app.json).
 * None of it changes an answer. The values here are the built-in ones, and the limits are this build's own.
 */
data class FeatureSettings(
    /** The 3D map in Live boats; without it the tab has the 2D one. */
    val bay3d: Boolean = true,
    /** The boat likely to run a ferry (docs/flows/likely-boat.md). */
    val likelyBoat: Boolean = true,
    /** The parking line and lots (docs/flows/parking.md). */
    val parking: Boolean = true,
    /** The question after a trip. */
    val tripCheck: Boolean = true,
    /** The ask for a store rating (docs/flows/store-review.md), and how much use comes before it. */
    val rating: Boolean = true,
    val ratingDays: Int = 5,
    val ratingAlerts: Int = 3,
) {
    /**
     * These settings with a pack's laid over them. An unknown name, a value of another type and a number outside
     * its limits are left out.
     *
     * Flow: docs/flows/app-content.md#lay-the-settings-over-the-built-in-ones
     */
    fun with(values: Map<String, JsonElement>): FeatureSettings {
        fun value(name: String) = (values[name] as? JsonPrimitive)?.takeUnless { it.isString }

        fun flag(
            name: String,
            builtIn: Boolean,
        ) = value(name)?.booleanOrNull ?: builtIn

        fun number(
            name: String,
            builtIn: Int,
            limits: IntRange,
        ) = value(name)?.intOrNull?.takeIf { it in limits } ?: builtIn
        return FeatureSettings(
            bay3d = flag("bay3d", bay3d),
            likelyBoat = flag("likelyBoat", likelyBoat),
            parking = flag("parking", parking),
            tripCheck = flag("tripCheck", tripCheck),
            rating = flag("rating", rating),
            ratingDays = number("ratingDays", ratingDays, RATING_DAYS),
            ratingAlerts = number("ratingAlerts", ratingAlerts, RATING_ALERTS),
        )
    }

    private companion object {
        val RATING_DAYS = 1..60
        val RATING_ALERTS = 1..50
    }
}
