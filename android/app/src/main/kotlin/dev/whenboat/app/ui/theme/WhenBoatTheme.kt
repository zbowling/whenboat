// THE single source of WhenBoat's look: colour tokens, type styles and shapes
// (Study A, "printed timetable", from docs/design/README.md), applied to
// Material 3 so stock components pick them up. Screens read WB.colors,
// WB.type and WB.shapes and never define their own. To restyle the app, edit
// this file (and res/values*/colors.xml, which the RemoteViews widget uses).
package dev.whenboat.app.ui.theme

import android.app.UiModeManager
import android.content.Context
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

@Immutable
data class Tokens(
    val paper: Color,
    val ink: Color,
    val ink2: Color,
    val rule: Color,
    val accent: Color,
    val wash: Color,
    val dark: Boolean,
)

val LightTokens =
    Tokens(
        paper = Color(0xFFF4EFE4),
        ink = Color(0xFF13223A),
        ink2 = Color(0xFF4B5870),
        rule = Color(0xFFD9CFBC),
        accent = Color(0xFFB33A26),
        wash = Color(0xFFEAE3D4),
        dark = false,
    )
val DarkTokens =
    Tokens(
        paper = Color(0xFF0D1522),
        ink = Color(0xFFEFE8D8),
        ink2 = Color(0xFFA3AEC0),
        rule = Color(0xFF243049),
        accent = Color(0xFFF07A5F),
        wash = Color(0xFF131D2E),
        dark = true,
    )

/** The OS "high contrast" variants from the design system. */
fun Tokens.highContrast(): Tokens =
    if (dark) {
        copy(ink = Color(0xFFFFFFFF), ink2 = Color(0xFFD0D8E4), rule = Color(0xFF5A6A88), accent = Color(0xFFFF9A80))
    } else {
        copy(ink = Color(0xFF0A1424), ink2 = Color(0xFF2E3A50), rule = Color(0xFF9C907A), accent = Color(0xFF8E2A1A))
    }

val LocalTokens = staticCompositionLocalOf { LightTokens }

/** Tabular lining figures for every number. */
private const val TNUM = "tnum, lnum"

@Immutable
data class WhenBoatType(
    val headline: TextStyle,
    val detail: TextStyle,
    val next: TextStyle,
    val routeStop: TextStyle,
    val routeLabel: TextStyle,
    val tableTime: TextStyle,
    val body: TextStyle,
    val footnote: TextStyle,
    val wordmark: TextStyle,
    val link: TextStyle,
    val title: TextStyle,
    /** The selected (first) upcoming row. */
    val tableTimeSelected: TextStyle,
    /** "leave 5:45" beside a departure. */
    val tableLeave: TextStyle,
    val footnoteStrong: TextStyle,
    /** Smallest the headline may shrink to on narrow screens / huge text. */
    val headlineMinSize: TextUnit,
)

private val base = TextStyle(fontFamily = FontFamily.Default, fontFeatureSettings = TNUM)

val WhenBoatTypography =
    WhenBoatType(
        headline = base.copy(fontSize = 64.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.035).em, lineHeight = 62.72.sp),
        detail = base.copy(fontSize = 21.sp, fontWeight = FontWeight.Medium, lineHeight = 27.sp),
        next = base.copy(fontSize = 17.sp, fontWeight = FontWeight.Normal, lineHeight = 22.sp),
        routeStop = base.copy(fontSize = 19.sp, fontWeight = FontWeight.SemiBold, lineHeight = 24.sp),
        routeLabel = base.copy(fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.12.em, lineHeight = 14.sp),
        tableTime = base.copy(fontSize = 17.sp, fontWeight = FontWeight.Medium, lineHeight = 22.sp),
        body = base.copy(fontSize = 16.sp, fontWeight = FontWeight.Normal, lineHeight = 22.sp),
        footnote = base.copy(fontSize = 13.sp, fontWeight = FontWeight.Normal, lineHeight = 18.sp),
        wordmark = base.copy(fontSize = 15.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.02.em),
        link = base.copy(fontSize = 17.sp, fontWeight = FontWeight.SemiBold, lineHeight = 22.sp),
        title = base.copy(fontSize = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.02).em, lineHeight = 32.sp),
        tableTimeSelected = base.copy(fontSize = 17.sp, fontWeight = FontWeight.SemiBold, lineHeight = 22.sp),
        tableLeave = base.copy(fontSize = 17.sp, fontWeight = FontWeight.Normal, lineHeight = 22.sp),
        footnoteStrong = base.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold, lineHeight = 18.sp),
        headlineMinSize = 40.sp,
    )

val LocalType = staticCompositionLocalOf { WhenBoatTypography }

/** Study A has no cards or pills: circles for icon buttons, near-square boxes otherwise. */
@Immutable
data class WhenBoatShapes(
    val iconButton: Shape,
    val box: Shape,
    val tag: Shape,
    /** Hairline and top-rule widths. */
    val hairline: Dp,
    val rule: Dp,
)

val WhenBoatShapeSet =
    WhenBoatShapes(
        iconButton = CircleShape,
        box = RoundedCornerShape(4.dp),
        tag = RoundedCornerShape(4.dp),
        hairline = 1.dp,
        rule = 1.5.dp,
    )

val LocalShapes = staticCompositionLocalOf { WhenBoatShapeSet }

object WB {
    val colors: Tokens @Composable get() = LocalTokens.current
    val type: WhenBoatType @Composable get() = LocalType.current
    val shapes: WhenBoatShapes @Composable get() = LocalShapes.current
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

@Composable
fun WhenBoatTheme(
    dark: Boolean = isSystemInDarkTheme(),
    highContrast: Boolean = prefersHighContrast(LocalContext.current),
    content: @Composable () -> Unit,
) {
    val base = if (dark) DarkTokens else LightTokens
    val t = if (highContrast) base.highContrast() else base
    val scheme =
        if (dark) {
            darkColorScheme(
                primary = t.ink,
                onPrimary = t.paper,
                secondary = t.ink2,
                onSecondary = t.paper,
                tertiary = t.accent,
                onTertiary = t.paper,
                background = t.paper,
                onBackground = t.ink,
                surface = t.paper,
                onSurface = t.ink,
                surfaceVariant = t.wash,
                onSurfaceVariant = t.ink2,
                surfaceContainer = t.paper,
                surfaceContainerLow = t.paper,
                surfaceContainerHigh = t.wash,
                surfaceContainerHighest = t.wash,
                surfaceContainerLowest = t.paper,
                outline = t.rule,
                outlineVariant = t.rule,
                error = t.accent,
                onError = t.paper,
                primaryContainer = t.wash,
                onPrimaryContainer = t.ink,
                secondaryContainer = t.wash,
                onSecondaryContainer = t.ink,
                inverseSurface = t.ink,
                inverseOnSurface = t.paper,
                scrim = Color.Black,
            )
        } else {
            lightColorScheme(
                primary = t.ink,
                onPrimary = t.paper,
                secondary = t.ink2,
                onSecondary = t.paper,
                tertiary = t.accent,
                onTertiary = t.paper,
                background = t.paper,
                onBackground = t.ink,
                surface = t.paper,
                onSurface = t.ink,
                surfaceVariant = t.wash,
                onSurfaceVariant = t.ink2,
                surfaceContainer = t.paper,
                surfaceContainerLow = t.paper,
                surfaceContainerHigh = t.wash,
                surfaceContainerHighest = t.wash,
                surfaceContainerLowest = t.paper,
                outline = t.rule,
                outlineVariant = t.rule,
                error = t.accent,
                onError = t.paper,
                primaryContainer = t.wash,
                onPrimaryContainer = t.ink,
                secondaryContainer = t.wash,
                onSecondaryContainer = t.ink,
                inverseSurface = t.ink,
                inverseOnSurface = t.paper,
                scrim = Color.Black,
            )
        }
    val type = WhenBoatTypography
    val m3Type =
        Typography().let { d ->
            d.copy(
                bodyLarge = d.bodyLarge.merge(type.body),
                bodyMedium = d.bodyMedium.merge(type.body.copy(fontSize = 15.sp)),
                bodySmall = d.bodySmall.merge(type.footnote),
                labelLarge = d.labelLarge.merge(type.body.copy(fontWeight = FontWeight.SemiBold)),
                titleLarge = d.titleLarge.merge(type.title.copy(fontSize = 22.sp)),
                titleMedium = d.titleMedium.merge(type.routeStop.copy(fontSize = 17.sp)),
                headlineSmall = d.headlineSmall.merge(type.title),
            )
        }
    CompositionLocalProvider(LocalTokens provides t, LocalType provides type, LocalShapes provides WhenBoatShapeSet) {
        MaterialTheme(colorScheme = scheme, typography = m3Type, content = content)
    }
}
