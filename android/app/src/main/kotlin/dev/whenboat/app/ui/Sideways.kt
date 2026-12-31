// How one page takes another's place, sideways (docs/design/motion-accessibility.md, "Small moves").
package dev.whenboat.app.ui

import androidx.compose.animation.ContentTransform
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith

/** The page that comes starts a sixth of its width off; the one that goes moves a twelfth. */
private const val COMES_FROM = 6
private const val GOES_TO = 12

/** A page comes in from the side it is on: [way] 1 for the end side, -1 for the start. */
internal fun sideways(way: Int): ContentTransform {
    val fade = tween<Float>(FADE_MS)
    return (fadeIn(fade) + slideInHorizontally(tween(SCREEN_MS, easing = Settle)) { way * it / COMES_FROM }) togetherWith
        (fadeOut(fade) + slideOutHorizontally(tween(SCREEN_MS, easing = Settle)) { -way * it / GOES_TO })
}
