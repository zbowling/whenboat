package dev.whenboat.app.ui.bay

import android.content.Context

/** Horizon OS has no 3D map in its panel. */
@Suppress("UNUSED_PARAMETER", "RedundantSuspendModifier", "FunctionOnlyReturningConstant")
internal suspend fun bayRenderer(
    context: Context,
    models: BayModels,
): BayRenderer? = null
