@file:Suppress("MagicNumber") // The picture's layout in its own pixels (docs/design/boat-card.md), as the web board's share-card.ts.

package dev.whenboat.app.ui.share

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.graphics.Typeface
import dev.whenboat.app.R
import dev.whenboat.app.ui.bay.BayModels
import dev.whenboat.app.ui.bay.BayScene
import dev.whenboat.app.ui.bay.BayShot
import dev.whenboat.app.ui.portrait
import dev.whenboat.core.engine.ShareCard

/** Draws a still of the 3D Bay from a camera; null when it can't. */
internal fun interface BayPictures {
    suspend fun draw(
        scene: BayScene,
        models: BayModels,
        shot: BayShot,
        width: Int,
        height: Int,
    ): Bitmap?
}

/** The picture a rider shares: the 3D scene, then the engine's words on the water (docs/design/boat-card.md). */
internal object BoatPicture {
    const val WIDTH = 1080
    const val HEIGHT = 1350
    private const val EDGE = 64f
    private const val ROOM = WIDTH - 2 * EDGE
    private const val BASE = HEIGHT - EDGE
    private const val BRAND = "WhenBoat"
    private val INK = Color.rgb(11, 37, 69)
    private val LEAD = Style(42f, 700)
    private val VALUE = Style(176f, 700, spacing = -6f)
    private val PERIOD = Style(76f, 700)
    private val DETAIL = Style(36f, 400)
    private val NAME = Style(36f, 700)
    private val CREDIT = Style(20f, 400)

    /** [scene] null: no 3D here, so the portrait of the boat called [name] stands in. */
    fun paint(
        context: Context,
        card: ShareCard,
        name: String,
        scene: Bitmap?,
    ): Bitmap {
        val picture = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(picture)
        if (scene != null) canvas.drawBitmap(scene, 0f, 0f, null) else stillLife(context, canvas, name)
        val words = Words(canvas, context.resources.getFont(R.font.arimo))
        words.write(card.lead, EDGE, BASE - 250, LEAD, ROOM)
        val room = if (card.period == null) 0f else 190f
        val wide = words.write(card.value, EDGE - 6, BASE - 82, VALUE, ROOM - room)
        card.period?.let { words.write(it, EDGE + wide + 14, BASE - 82, PERIOD, room) }
        words.write(card.detail, EDGE, BASE, DETAIL, ROOM - 330)
        val brand = words.width(BRAND, NAME)
        words.write(BRAND, WIDTH - EDGE - brand, BASE, NAME, ROOM)
        context.getDrawable(R.drawable.whenboat_mark)?.run {
            val left = (WIDTH - EDGE - brand - 98).toInt()
            setBounds(left, (BASE - 34).toInt(), left + 84, (BASE + 8).toInt())
            draw(canvas)
        }
        if (scene != null) words.write("© OpenStreetMap", EDGE, HEIGHT - 22f, CREDIT, ROOM)
        return picture
    }

    private fun stillLife(
        context: Context,
        canvas: Canvas,
        name: String,
    ) {
        val sky = LinearGradient(0f, 0f, 0f, 810f, Color.rgb(156, 200, 242), Color.rgb(234, 244, 254), Shader.TileMode.CLAMP)
        canvas.drawPaint(Paint().apply { shader = sky })
        canvas.drawRect(0f, 700f, WIDTH.toFloat(), HEIGHT.toFloat(), Paint().apply { color = Color.rgb(58, 163, 207) })
        context.getDrawable(portrait(name))?.run {
            setBounds(190, 290, 890, 747)
            draw(canvas)
        }
    }

    private class Style(
        val size: Float,
        val weight: Int,
        val spacing: Float = 0f,
    )

    private class Words(
        private val canvas: Canvas,
        private val face: Typeface,
    ) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply { color = INK }

        fun width(
            text: String,
            style: Style,
            size: Float = style.size,
        ): Float {
            paint.typeface = Typeface.create(face, style.weight, false)
            paint.textSize = size
            paint.letterSpacing = style.spacing / size
            return paint.measureText(text)
        }

        /** Text no wider than [room]: smaller where it has to be. Returns how wide it is. */
        fun write(
            text: String,
            x: Float,
            y: Float,
            style: Style,
            room: Float,
        ): Float {
            var size = style.size
            while (width(text, style, size) > room && size > 20) size -= 2
            canvas.drawText(text, x, y, paint)
            return paint.measureText(text)
        }
    }
}
