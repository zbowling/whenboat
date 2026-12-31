// Which model and portrait a boat gets by its name. A name it doesn't know gets the generic ferry.
// Rules: docs/design/miniatures.md.
package dev.whenboat.app.ui

import androidx.annotation.DrawableRes
import dev.whenboat.app.R

private val HULLS =
    mapOf(
        "woodstock" to listOf("woodstock"),
        "dorado" to listOf("dorado", "delphinus"),
        // Dorado class too, with the upper deck enclosed.
        "karl" to listOf("karl", "zalophus"),
        "hydrus" to listOf("argo", "carina", "cetus", "hydrus"),
        "gemini" to listOf("gemini", "pisces", "scorpio", "taurus"),
        "pyxis" to listOf("lyra", "pyxis", "vela"),
        "intintoli" to listOf("intintoli", "mare island"),
        "peralta" to listOf("peralta"),
        "breeze" to listOf("bay breeze"),
        // Golden Gate Ferry's.
        "spaulding" to listOf("marin", "sonoma", "san francisco"),
        "delnorte" to listOf("del norte"),
        "napa" to listOf("napa", "golden gate"),
        "mendocino" to listOf("mendocino"),
    ).flatMap { (hull, names) -> names.map { it to hull } }.toMap()

private val PORTRAITS =
    mapOf(
        "woodstock" to R.drawable.fleet_woodstock,
        "dorado" to R.drawable.fleet_dorado,
        "karl" to R.drawable.fleet_karl,
        "hydrus" to R.drawable.fleet_hydrus,
        "gemini" to R.drawable.fleet_gemini,
        "pyxis" to R.drawable.fleet_pyxis,
        "intintoli" to R.drawable.fleet_intintoli,
        "peralta" to R.drawable.fleet_peralta,
        "breeze" to R.drawable.fleet_breeze,
        "spaulding" to R.drawable.fleet_spaulding,
        "delnorte" to R.drawable.fleet_delnorte,
        "napa" to R.drawable.fleet_napa,
        "mendocino" to R.drawable.fleet_mendocino,
    )

internal fun hull(name: String) = HULLS[name.trim().lowercase().removePrefix("mv ")] ?: "ferry"

@DrawableRes
internal fun portrait(name: String): Int = PORTRAITS[hull(name)] ?: R.drawable.fleet_ferry
