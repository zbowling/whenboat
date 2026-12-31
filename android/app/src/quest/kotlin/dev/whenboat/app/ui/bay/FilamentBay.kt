package dev.whenboat.app.ui.bay

import android.content.Context

/** Horizon OS has no 3D map in its panel. Rules: docs/design/studies/bay/README.md. */
@Suppress("UNUSED_PARAMETER", "RedundantSuspendModifier", "FunctionOnlyReturningConstant")
internal suspend fun bayRenderer(
    context: Context,
    models: BayModels,
): BayRenderer? = null
