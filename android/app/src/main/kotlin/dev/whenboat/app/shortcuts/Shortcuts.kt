// App shortcuts (docs/design/surfaces.md, "Android extras"): "Your trip",
// "Your way back" and "Remind me for the next boat", declared statically in
// res/xml/shortcuts.xml so launchers and the Google assistant see them from
// install, before the app has ever run. The same file declares the
// actions.intent.OPEN_APP_FEATURE capability with each shortcut's names as
// inline inventory ("Hey Google, open your way back on WhenBoat"). The product
// has no named commutes (docs/domain/commute-model.md): the ids and links keep
// `evening` / `morning` and `commute/`, and the older spoken names stay in the
// inventory only so a rider who still says them is understood.
package dev.whenboat.app.shortcuts

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.annotation.ArrayRes
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.net.toUri
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.core.engine.Direction

object Shortcuts {
    const val EVENING = "evening"
    const val MORNING = "morning"
    const val REMIND_NEXT = "remind_next"

    /** The OPEN_APP_FEATURE parameter the assistant fills: a shortcut id or one of its names. */
    const val EXTRA_FEATURE = "feature"

    private data class Entry(
        val id: String,
        val link: String,
        @param:ArrayRes val names: Int,
    )

    private val entries =
        listOf(
            Entry(EVENING, "whenboat://commute/evening", R.array.shortcut_evening_names),
            Entry(MORNING, "whenboat://commute/morning", R.array.shortcut_morning_names),
            Entry(REMIND_NEXT, "whenboat://remind", R.array.shortcut_remind_names),
        )

    /** The deep link for an assistant's `feature` value (an id or a listed name, any case), or null. */
    fun linkForFeature(
        context: Context,
        feature: String,
    ): Uri? {
        val f = feature.trim()
        return entries
            .firstOrNull { e -> e.id.equals(f, true) || context.resources.getStringArray(e.names).any { it.equals(f, true) } }
            ?.link
            ?.toUri()
    }

    /** The link an intent stands for: its data, or the assistant's feature extra. */
    fun linkFor(
        context: Context,
        intent: Intent,
    ): Uri? = intent.data ?: intent.getStringExtra(EXTRA_FEATURE)?.let { linkForFeature(context, it) }

    /** Tells the launcher the rider did what a shortcut does, so it ranks that shortcut (WhenBoat only: Woodstock has none). */
    fun reportUsed(
        context: Context,
        id: String,
    ) {
        if (!Variant.current.commuteSurfaces) return
        ShortcutManagerCompat.reportShortcutUsed(context, id)
    }

    fun idFor(direction: Direction): String = if (direction == Direction.Evening) EVENING else MORNING
}
