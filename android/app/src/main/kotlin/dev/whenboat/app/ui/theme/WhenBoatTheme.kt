// THE single source of WhenBoat's look: the calm v3 "Sky panel" tokens from
// docs/design/tokens.md (colour, type, space, shape), applied to Material 3 so
// stock components pick them up. Screens read WB.colors, WB.type and
// WB.shapes and never define their own. Token names match Apple and the web.
// The RemoteViews widget mirrors the colours in res/values*/colors.xml.
// Woodstock by WhenBoat's study D "Harbor night" palette lives here too
// (docs/design/woodstock.md, "Tokens"): the same type, space and shapes, and
// the role colours below in place of WhenBoat's single `blue` accent.
package dev.whenboat.app.ui.theme

import android.app.UiModeManager
import android.content.Context
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.whenboat.app.R
import dev.whenboat.app.Variant

/**
 * The six colours. There are no others (docs/design/tokens.md). The roles
 * after [dark] are where a shared component uses one of them; each defaults to
 * WhenBoat's choice, and only Woodstock's palette sets them
 * (docs/design/woodstock.md, "Role mapping").
 */
@Immutable
data class Tokens(
    /** Page. */
    val bg: Color,
    /** The answer panel, the flip button and the reminder sheet's alert block. */
    val panel: Color,
    /** Primary text, the number, the boat. */
    val ink: Color,
    /** Secondary text, labels, the footnote. */
    val ink2: Color,
    /**
     * The single accent: lead, links, the route line, the bell, the wave, the
     * mark's speed dash. Woodstock has no text accent (its actions are `ink`
     * semibold), so its `blue` is its `ink`; its graphics use [sea].
     */
    val blue: Color,
    /** Row hairlines. */
    val rule: Color,
    val dark: Boolean,
    /** `Leave here in`. */
    val lead: Color = blue,
    /** The middle dot in the answer's detail (`Leave by 5:16 · 5:26 ferry`). */
    val dot: Color = blue,
    /** The answer's number and unit (`12` `min`) and `Leave now`; other headlines stay [ink]. */
    val num: Color = ink,
    /** Graphics only, never text: the route line and its dots, the wave, the speed dash. */
    val sea: Color = blue,
    /** The route line's opacity. */
    val routeAlpha: Float = 0.55f,
    /** The wave's opacity. */
    val waveAlpha: Float = 0.7f,
    /** The boat on the wave (hull and funnel). */
    val boat: Color = ink,
    /** The boat's outline, where the boat alone would not hold on the panel; Unspecified: none. */
    val boatEdge: Color = Color.Unspecified,
) {
    /**
     * Derived, not a new colour (tokens.md, "Derived roles"): [ink2] mixed toward
     * [bg] in sRGB, 75 % in light and 60 % in dark, as the web's `--control`.
     * The outline of a control whose boundary is its only cue (a text field,
     * a stepper's circle, an off switch, an unselected chip): at least 3:1 on
     * bg and panel in every set (WCAG 1.4.11), where [rule] (1.2:1 in light)
     * stays the hairline between rows and never outlines a control.
     */
    val control: Color get() = mixSrgb(ink2, bg, if (dark) CONTROL_DARK else CONTROL_LIGHT)
}

private const val CONTROL_LIGHT = 0.75f
private const val CONTROL_DARK = 0.6f

/** CSS `color-mix(in srgb, [a] [p], [b])`: each gamma-encoded channel mixed, rounded to 8 bits as the web's. */
internal fun mixSrgb(
    a: Color,
    b: Color,
    p: Float,
): Color {
    fun ch(
        x: Float,
        y: Float,
    ) = Math.round((x * p + y * (1 - p)) * 255f) / 255f
    return Color(ch(a.red, b.red), ch(a.green, b.green), ch(a.blue, b.blue))
}

val LightTokens =
    Tokens(
        bg = Color(0xFFFFFFFF),
        panel = Color(0xFFF3F8FE),
        ink = Color(0xFF0B2545),
        ink2 = Color(0xFF5B6B82),
        blue = Color(0xFF1B6CD8),
        rule = Color(0xFFE4ECF6),
        dark = false,
    )

val DarkTokens =
    Tokens(
        bg = Color(0xFF08172A),
        panel = Color(0xFF0D2038),
        ink = Color(0xFFEAF2FF),
        ink2 = Color(0xFF93A6C0),
        blue = Color(0xFF6EAEFF),
        rule = Color(0xFF17304D),
        dark = true,
    )

val LightHighContrastTokens =
    Tokens(
        bg = Color(0xFFFFFFFF),
        panel = Color(0xFFEEF5FE),
        ink = Color(0xFF04152B),
        ink2 = Color(0xFF33445C),
        blue = Color(0xFF0B4FA8),
        rule = Color(0xFF9DB3CC),
        dark = false,
        // Increase Contrast draws the wave at full strength (motion spec §7: 7.1:1 on the panel).
        waveAlpha = 1f,
    )

val DarkHighContrastTokens =
    Tokens(
        bg = Color(0xFF000000),
        panel = Color(0xFF0A1A30),
        ink = Color(0xFFFFFFFF),
        ink2 = Color(0xFFC9D6E8),
        blue = Color(0xFF9CC8FF),
        rule = Color(0xFF4C6A90),
        dark = true,
        waveAlpha = 1f,
    )

// ---- Woodstock by WhenBoat: study D "Harbor night" ----------------------------
// web/brand/studies/woodstock/d-harbor-night.html is authoritative: its .light
// and .dark blocks, and the increased-contrast sets in its comment. Yellow means
// one thing, the boat and when to leave for it: in dark only the number and the
// boat are yellow; in light only the boat, outlined in ink. Text is never
// yellow on a light ground.

private val HarborNavy = Color(0xFF0B1626)
private val WoodstockYellow = Color(0xFFFFC93C)
private val WoodstockYellowHighContrast = Color(0xFFFFD34F)

val WoodstockLightTokens =
    Tokens(
        bg = Color(0xFFFFFFFF),
        panel = Color(0xFFEEF3F9),
        ink = HarborNavy,
        ink2 = Color(0xFF525C6C),
        blue = HarborNavy,
        rule = Color(0xFFE2E8F0),
        dark = false,
        lead = Color(0xFF525C6C),
        dot = Color(0xFF525C6C),
        num = HarborNavy,
        sea = Color(0xFF4A78B8),
        routeAlpha = 1f,
        waveAlpha = 1f,
        boat = WoodstockYellow,
        boatEdge = HarborNavy,
    )

val WoodstockDarkTokens =
    Tokens(
        bg = HarborNavy,
        panel = Color(0xFF13243B),
        ink = Color(0xFFF3EEE3),
        ink2 = Color(0xFF9DAABD),
        blue = Color(0xFFF3EEE3),
        rule = Color(0xFF22365A),
        dark = true,
        lead = Color(0xFF9DAABD),
        dot = Color(0xFF9DAABD),
        num = WoodstockYellow,
        sea = Color(0xFF5E8DCC),
        routeAlpha = 1f,
        waveAlpha = 1f,
        boat = WoodstockYellow,
    )

val WoodstockLightHighContrastTokens =
    Tokens(
        bg = Color(0xFFFFFFFF),
        panel = Color(0xFFE8EEF6),
        ink = Color(0xFF050B14),
        ink2 = Color(0xFF3A4352),
        blue = Color(0xFF050B14),
        rule = Color(0xFF9FB0C6),
        dark = false,
        lead = Color(0xFF3A4352),
        dot = Color(0xFF3A4352),
        num = Color(0xFF050B14),
        sea = Color(0xFF2C5A99),
        routeAlpha = 1f,
        waveAlpha = 1f,
        boat = WoodstockYellow,
        boatEdge = Color(0xFF050B14),
    )

val WoodstockDarkHighContrastTokens =
    Tokens(
        bg = Color(0xFF000000),
        panel = HarborNavy,
        ink = Color(0xFFFFFFFF),
        ink2 = Color(0xFFC3CDDB),
        blue = Color(0xFFFFFFFF),
        rule = Color(0xFF4C6A90),
        dark = true,
        lead = Color(0xFFC3CDDB),
        dot = Color(0xFFC3CDDB),
        num = WoodstockYellowHighContrast,
        sea = Color(0xFF8DB4E8),
        routeAlpha = 1f,
        waveAlpha = 1f,
        boat = WoodstockYellowHighContrast,
    )

fun tokens(
    dark: Boolean,
    highContrast: Boolean,
    variant: Variant = Variant.current,
): Tokens =
    if (variant == Variant.Woodstock) {
        when {
            dark && highContrast -> WoodstockDarkHighContrastTokens
            dark -> WoodstockDarkTokens
            highContrast -> WoodstockLightHighContrastTokens
            else -> WoodstockLightTokens
        }
    } else {
        when {
            dark && highContrast -> DarkHighContrastTokens
            dark -> DarkTokens
            highContrast -> LightHighContrastTokens
            else -> LightTokens
        }
    }

val LocalTokens = staticCompositionLocalOf { LightTokens }

/**
 * Arimo: Helvetica/Arial metrics, bundled because Android has no Helvetica.
 * One variable file (wght 400–700) serves every role.
 */
val Arimo: FontFamily =
    FontFamily(
        arimo(FontWeight.Normal),
        arimo(FontWeight.Medium),
        arimo(FontWeight.SemiBold),
        arimo(FontWeight.Bold),
    )

@OptIn(ExperimentalTextApi::class)
private fun arimo(weight: FontWeight) =
    Font(R.font.arimo_variable, weight, variationSettings = FontVariation.Settings(FontVariation.weight(weight.weight)))

/** Tabular figures for every time; Arimo's default digits are already tabular. */
private const val TNUM = "tnum"

/** Line boxes hug the text, so spacing below comes from the layout, as in the study. */
private val tight = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None)

// Tracking 0 unless a role says otherwise (tokens.md), also where it is merged into Material's own roles.
private val base = TextStyle(fontFamily = Arimo, lineHeightStyle = tight, letterSpacing = 0.sp)

/** Type roles from docs/design/tokens.md. Sizes are sp and scale with the system font size. */
@Immutable
data class WhenBoatType(
    /** `12` in `12 min`. Capped by [numberMax]. */
    val number: TextStyle,
    /** `min`, `hr`: scales with the number. */
    val unit: TextStyle,
    /** `Leave now`, `No more boats today`, `Timetable expired`… Capped by [headlineMax]. */
    val headline: TextStyle,
    /** `Leave here in`, in `blue`. */
    val lead: TextStyle,
    val detail: TextStyle,
    /** `Next option: leave 5:45`, in `ink2`. */
    val next: TextStyle,
    /** Answer notes and notices. */
    val note: TextStyle,
    /** `Times in Pacific Time`. */
    val zoneNote: TextStyle,
    /** `Remind me to leave`, in `blue`. */
    val remind: TextStyle,
    val stopName: TextStyle,
    /** `EVENING · AUTOMATIC · FROM`, `TO`, section headers: uppercase `ink2`. */
    val routeLabel: TextStyle,
    /** The journey line above FROM (`You · 0.6 mi away · 15 min walk`), in `ink2`. Capped by [youLineMax]. */
    val youLine: TextStyle,
    val rowTime: TextStyle,
    val rowLeave: TextStyle,
    val rowLeaveSelected: TextStyle,
    /** `Full timetable`, in `blue`. */
    val link: TextStyle,
    val footnote: TextStyle,
    /** `WhenBoat` next to the mark. Fixed size. */
    val wordmark: TextStyle,
    /** Screen titles (`Timetable`). */
    val title: TextStyle,
    /** Plain form text: settings rows, the commute editor. */
    val body: TextStyle,
    /** The reminder sheet's alert time. */
    val alertTime: TextStyle,
    /** Filled-button label. */
    val button: TextStyle,
    /** The track's `Likely boarding` (and its warning glyph), in `ink2` (motion spec §4.4). Capped by [trackLabelMax]. */
    val trackLabel: TextStyle,
    /** Largest the number may grow at any font scale. */
    val numberMax: Dp,
    /** The number's starting size at widths ≤ 360 dp. */
    val numberNarrow: TextUnit,
    /** Smallest the number may shrink to before the parts wrap. */
    val numberMin: TextUnit,
    /** Largest the other-state headline may grow at any font scale. */
    val headlineMax: Dp,
    /** Smallest the headline shrinks to for its longest word to fit. */
    val headlineMin: TextUnit,
    /** Route labels stop growing here (≈ AX2). */
    val routeLabelMax: Dp,
    /** The journey line stops growing at AX2, as the route label does. */
    val youLineMax: Dp,
    /** The track label stops growing at AX2, as the route label does. */
    val trackLabelMax: Dp,
)

val WhenBoatTypography =
    WhenBoatType(
        number = base.copy(fontSize = 96.sp, lineHeight = 91.2.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.035).em),
        unit = base.copy(fontSize = 44.sp, lineHeight = 48.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em),
        headline = base.copy(fontSize = 40.sp, lineHeight = 42.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.02).em),
        lead = base.copy(fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.Medium, letterSpacing = (-0.01).em),
        detail = base.copy(fontSize = 20.sp, lineHeight = 25.sp, fontWeight = FontWeight.Medium, fontFeatureSettings = TNUM),
        next = base.copy(fontSize = 16.sp, lineHeight = 20.8.sp, fontWeight = FontWeight.Normal, fontFeatureSettings = TNUM),
        note = base.copy(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Normal, fontFeatureSettings = TNUM),
        zoneNote = base.copy(fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.Normal),
        remind = base.copy(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = TNUM),
        stopName = base.copy(fontSize = 17.sp, lineHeight = 21.25.sp, fontWeight = FontWeight.Medium),
        routeLabel = base.copy(fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.08.em),
        youLine = base.copy(fontSize = 13.sp, lineHeight = 17.sp, fontWeight = FontWeight.Normal, fontFeatureSettings = TNUM),
        rowTime = base.copy(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.Bold, fontFeatureSettings = TNUM),
        rowLeave = base.copy(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.Normal, fontFeatureSettings = TNUM),
        rowLeaveSelected = base.copy(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.Medium, fontFeatureSettings = TNUM),
        link = base.copy(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
        footnote = base.copy(fontSize = 12.sp, lineHeight = 16.8.sp, fontWeight = FontWeight.Normal, fontFeatureSettings = TNUM),
        wordmark = base.copy(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.01).em),
        title = base.copy(fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.01).em),
        body = base.copy(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.Normal, fontFeatureSettings = TNUM),
        alertTime = base.copy(fontSize = 40.sp, lineHeight = 44.sp, fontWeight = FontWeight.Bold, fontFeatureSettings = TNUM),
        button = base.copy(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
        trackLabel = base.copy(fontSize = 12.sp, lineHeight = 15.sp, fontWeight = FontWeight.Medium),
        numberMax = 132.dp,
        numberNarrow = 84.sp,
        numberMin = 56.sp,
        headlineMax = 64.dp,
        headlineMin = 28.sp,
        routeLabelMax = 20.dp,
        youLineMax = 24.dp,
        trackLabelMax = 22.dp,
    )

val LocalType = staticCompositionLocalOf { WhenBoatTypography }

/** Geometry from docs/design/tokens.md ("Space and shape"). */
@Immutable
data class WhenBoatShapes(
    /** The answer panel: radius 26. */
    val panel: Shape,
    /** The reminder sheet's alert block: radius 18. */
    val alertBlock: Shape,
    /** The filled primary button: radius 14. */
    val button: Shape,
    /** The flip button. */
    val circle: Shape,
    val hairline: Dp,
)

val WhenBoatShapeSet =
    WhenBoatShapes(
        panel = RoundedCornerShape(26.dp),
        alertBlock = RoundedCornerShape(18.dp),
        button = RoundedCornerShape(14.dp),
        circle = CircleShape,
        hairline = 1.dp,
    )

val LocalShapes = staticCompositionLocalOf { WhenBoatShapeSet }

/** Spacing from the design, on its 8 pt grid. */
object Space {
    val gutter = 24.dp

    /** Page gutter at widths ≤ [NARROW_WIDTH]. */
    val gutterNarrow = 16.dp

    /** The answer panel sits 8 dp outside the text column (16 dp from the screen edge). */
    val panelOutset = 8.dp
    val panelPaddingTop = 24.dp
    val panelPaddingSides = 22.dp
    val mastheadToRoute = 30.dp
    val routeToPanel = 34.dp

    /** An advisory banner between the route and the panel (docs/domain/advisories.md, as on the web board): 28 to its text. */
    val routeToBanner = 16.dp
    val bannerToPanel = 16.dp
    val panelToRows = 14.dp
    val rowsToLink = 16.dp
    val rowHeight = 48.dp
    val rowTimeColumn = 64.dp
    val rowTrailingColumn = 28.dp

    /** Android's minimum touch target. */
    val target = 48.dp
    val flip = 44.dp
}

val NARROW_WIDTH: Dp = 360.dp

/**
 * The clock column never grows wider than this (Apple's iPad and Mac column,
 * the web's left column): on a tablet or in landscape the panel stays a phone
 * panel, so the wave keeps its shape and the boat stays on its crest.
 */
val MAX_COLUMN: Dp = 480.dp

object WB {
    val colors: Tokens @Composable get() = LocalTokens.current
    val type: WhenBoatType @Composable get() = LocalType.current
    val shapes: WhenBoatShapes @Composable get() = LocalShapes.current
}

/** [style] at the current font scale, but never larger than [max] (a cap from tokens.md). */
@Composable
fun capped(
    style: TextStyle,
    max: Dp,
): TextStyle {
    val d = LocalDensity.current
    val size = with(d) { style.fontSize.toDp() }
    if (size <= max) return style
    val ratio = max / size
    return with(d) {
        style.copy(
            fontSize = max.toSp(),
            lineHeight = if (style.lineHeight.isSpecified()) (style.lineHeight.toDp() * ratio).toSp() else style.lineHeight,
        )
    }
}

private fun TextUnit.isSpecified() = this != TextUnit.Unspecified

/** [style] at a fixed size that ignores the system font scale (the wordmark). */
@Composable
fun fixedSize(style: TextStyle): TextStyle =
    with(LocalDensity.current) {
        style.copy(fontSize = (style.fontSize.value.dp).toSp(), lineHeight = (style.lineHeight.value.dp).toSp())
    }

/** True when the rider asked the OS for more contrast. */
fun prefersHighContrast(context: Context): Boolean {
    if (Build.VERSION.SDK_INT >= 34) {
        val ui = context.getSystemService(UiModeManager::class.java)
        if (ui != null && ui.contrast >= 0.5f) return true
    }
    return runCatching {
        Settings.Secure.getInt(context.contentResolver, "high_text_contrast_enabled", 0) == 1
    }.getOrDefault(false)
}

/** True when system animations are off; motion then switches instantly. */
fun animationsDisabled(context: Context): Boolean =
    Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f

private fun scheme(t: Tokens): ColorScheme {
    val s = if (t.dark) darkColorScheme() else lightColorScheme()
    return s.copy(
        primary = t.blue,
        onPrimary = t.bg,
        primaryContainer = t.panel,
        onPrimaryContainer = t.ink,
        secondary = t.blue,
        onSecondary = t.bg,
        secondaryContainer = t.panel,
        onSecondaryContainer = t.ink,
        tertiary = t.blue,
        onTertiary = t.bg,
        tertiaryContainer = t.panel,
        onTertiaryContainer = t.ink,
        background = t.bg,
        onBackground = t.ink,
        surface = t.bg,
        onSurface = t.ink,
        surfaceVariant = t.panel,
        onSurfaceVariant = t.ink2,
        surfaceTint = t.bg,
        surfaceBright = t.bg,
        surfaceDim = t.bg,
        surfaceContainerLowest = t.bg,
        surfaceContainerLow = t.bg,
        surfaceContainer = t.bg,
        surfaceContainerHigh = t.bg,
        surfaceContainerHighest = t.panel,
        inverseSurface = t.ink,
        inverseOnSurface = t.bg,
        inversePrimary = t.blue,
        // Material's outline is a control's edge (a field, a switch, a chip, the time picker's): `control`.
        // Its variant is the decorative hairline.
        outline = t.control,
        outlineVariant = t.rule,
        // Status is never shown by colour alone and there is no red: errors use ink + words.
        error = t.ink,
        onError = t.bg,
        errorContainer = t.panel,
        onErrorContainer = t.ink,
        scrim = Color.Black,
    )
}

private fun materialType(t: WhenBoatType): Typography {
    val d = Typography()

    fun TextStyle.arimo() = copy(fontFamily = Arimo, letterSpacing = 0.sp)
    return Typography(
        displayLarge = d.displayLarge.arimo(),
        displayMedium = d.displayMedium.arimo(),
        displaySmall = d.displaySmall.arimo(),
        headlineLarge = d.headlineLarge.arimo(),
        headlineMedium = d.headlineMedium.arimo(),
        headlineSmall = d.headlineSmall.merge(t.title),
        titleLarge = d.titleLarge.merge(t.title.copy(fontSize = 22.sp, lineHeight = 28.sp)),
        titleMedium = d.titleMedium.merge(t.stopName),
        titleSmall = d.titleSmall.arimo(),
        bodyLarge = d.bodyLarge.merge(t.body),
        bodyMedium = d.bodyMedium.merge(t.body.copy(fontSize = 15.sp, lineHeight = 20.sp)),
        bodySmall = d.bodySmall.merge(t.footnote.copy(fontSize = 13.sp, lineHeight = 18.sp)),
        labelLarge = d.labelLarge.merge(t.link),
        labelMedium = d.labelMedium.arimo(),
        labelSmall = d.labelSmall.arimo(),
    )
}

/** The app's theme: WhenBoat's tokens, or Woodstock's in the woodstock flavor ([variant]). */
@Composable
fun WhenBoatTheme(
    dark: Boolean = isSystemInDarkTheme(),
    highContrast: Boolean = prefersHighContrast(LocalContext.current),
    variant: Variant = Variant.current,
    content: @Composable () -> Unit,
) {
    val t = tokens(dark, highContrast, variant)
    val type = WhenBoatTypography
    CompositionLocalProvider(LocalTokens provides t, LocalType provides type, LocalShapes provides WhenBoatShapeSet) {
        MaterialTheme(colorScheme = scheme(t), typography = materialType(type), content = content)
    }
}
