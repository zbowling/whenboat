package dev.whenboat.app.ui

import androidx.annotation.DrawableRes
import dev.whenboat.app.R

internal fun hull(name: String) =
    when (name.trim().lowercase().removePrefix("mv ")) {
        "woodstock" -> "woodstock"

        "dorado", "delphinus" -> "dorado"

        // Dorado class too, with the upper deck enclosed.
        "karl", "zalophus" -> "karl"

        "argo", "carina", "cetus", "hydrus" -> "hydrus"

        "gemini", "pisces", "scorpio", "taurus" -> "gemini"

        "lyra", "pyxis", "vela" -> "pyxis"

        "intintoli", "mare island" -> "intintoli"

        "peralta" -> "peralta"

        "bay breeze" -> "breeze"

        else -> "ferry"
    }

@DrawableRes
internal fun portrait(name: String): Int =
    when (hull(name)) {
        "woodstock" -> R.drawable.fleet_woodstock
        "dorado" -> R.drawable.fleet_dorado
        "karl" -> R.drawable.fleet_karl
        "hydrus" -> R.drawable.fleet_hydrus
        "gemini" -> R.drawable.fleet_gemini
        "pyxis" -> R.drawable.fleet_pyxis
        "intintoli" -> R.drawable.fleet_intintoli
        "peralta" -> R.drawable.fleet_peralta
        "breeze" -> R.drawable.fleet_breeze
        else -> R.drawable.fleet_ferry
    }
