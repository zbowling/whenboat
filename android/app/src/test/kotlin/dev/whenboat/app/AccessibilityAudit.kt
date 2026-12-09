package dev.whenboat.app

import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityManager
import android.widget.FrameLayout
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.ViewRootForTest
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.ComposeContentTestRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.TextUnitType
import androidx.test.core.app.ApplicationProvider
import com.google.android.apps.common.testing.accessibility.framework.AccessibilityCheckPreset
import com.google.android.apps.common.testing.accessibility.framework.AccessibilityCheckResult.AccessibilityCheckResultType
import com.google.android.apps.common.testing.accessibility.framework.AccessibilityViewCheckResult
import com.google.android.apps.common.testing.accessibility.framework.Parameters
import com.google.android.apps.common.testing.accessibility.framework.ViewChecker
import com.google.android.apps.common.testing.accessibility.framework.utils.contrast.BitmapImage
import com.google.android.apps.common.testing.accessibility.framework.utils.contrast.ContrastSwatch
import com.google.android.apps.common.testing.accessibility.framework.utils.contrast.ContrastUtils
import com.google.common.collect.ImmutableSet
import dev.whenboat.app.ui.RAIL_ELEMENT_TAG
import dev.whenboat.app.ui.theme.WhenBoatTheme
import org.robolectric.Robolectric
import org.robolectric.Shadows
import org.robolectric.shadows.ShadowBuild
import java.io.File
import java.util.Locale
import kotlin.math.roundToInt
import kotlin.test.fail

/**
 * The accessibility audit (build 4): Google's Accessibility Test Framework
 * (ATF: the checks Espresso's AccessibilityChecks and Compose's
 * enableAccessibilityChecks run) under Robolectric, plus what ATF can't judge on
 * Compose: text contrast measured on the rendered pixels (ATF can't read a
 * Compose text colour, so its own TextContrastCheck is NOT_RUN there), non-text
 * contrast of icon-only controls, labels on actions, roles, live regions,
 * progress semantics and truncation.
 *
 * Each screen is audited in four looks ([looks]: light and dark, default and
 * 200 % text). What is found is compared with the flavor's committed baseline
 * (`src/test/a11y/whenboat.txt`, `src/testWoodstock/a11y/woodstock.txt`): the
 * known failures, documented, so the suite stays green while they're open and
 * fails on anything new, or on a fix (take the line out). Re-record with
 * `WHENBOAT_A11Y_RECORD=1` and review the diff. Every run also writes the full
 * report (INFO results and each look's TalkBack stops included) to
 * `build/reports/a11y/<flavor>.md`; `-Dwhenboat.a11yPixels=<dir>` (or the
 * env var `WHENBOAT_A11Y_PIXELS`) saves the pixels each look was judged on.
 *
 * Not verified here: TalkBack itself (what it speaks, focus moves, gestures) and
 * the Compose traversal order as TalkBack walks it (the stops are listed in tree
 * order). Semantics and pixels only.
 */
object AccessibilityAudit {
    /** One look a screen is audited in. */
    data class Look(
        val name: String,
        val dark: Boolean,
        val fontScale: Float,
    )

    val looks =
        listOf(
            Look("light", dark = false, fontScale = 1f),
            Look("dark", dark = true, fontScale = 1f),
            Look("light-200", dark = false, fontScale = 2f),
            Look("dark-200", dark = true, fontScale = 2f),
        )

    /** A failing check: [key] is what the baseline pins, [evidence] what the report shows. */
    data class Finding(
        val screen: String,
        val look: String,
        val check: String,
        val node: String,
        val evidence: String,
    ) {
        val key get() = "$screen | $look | $check | $node"
        val line get() = "$key  # $evidence"
    }

    /** A screen's audit: the failures, the INFO-level notes and its TalkBack stops per look (the last two for the report). */
    class Result(
        val findings: List<Finding>,
        val notes: List<Finding> = emptyList(),
        val stops: Map<String, List<String>> = emptyMap(),
    ) {
        operator fun plus(other: Result) = Result(findings + other.findings, notes + other.notes, stops + other.stops)
    }

    private val checks =
        ImmutableSet.copyOf(
            AccessibilityCheckPreset.getAccessibilityHierarchyChecksForPreset(AccessibilityCheckPreset.LATEST),
        )

    /** WCAG 2.x AA: 4.5:1 for text, 3:1 for large text (18 sp, or 14 sp bold) and for the parts of a control. */
    private const val TEXT_MIN = 4.5
    private const val LARGE_MIN = 3.0

    /** Rounding on measured pixels: a pair a hair under the line is not a finding. */
    private const val SLACK = 0.05

    /** Larger than this, a control is a row or a panel, not an icon button. */
    private const val ICON_MAX_DP = 64f

    /** ATF on [view]'s window, with [screen] (the window's pixels) for its image checks. */
    fun atf(
        view: View,
        screen: Bitmap,
    ): List<AccessibilityViewCheckResult> {
        val params =
            Parameters().apply {
                putScreenCapture(BitmapImage(screen))
                setSaveViewImages(false)
            }
        // On Robolectric's fingerprint ATF reads the View tree only, which has no Compose nodes. With it set aside (as
        // Roborazzi's checker does), ATF walks the accessibility nodes the app itself would give TalkBack.
        val fingerprint = Build.FINGERPRINT
        if (fingerprint == "robolectric") ShadowBuild.setFingerprint("whenboat-audit")
        try {
            return ViewChecker().setObtainCharacterLocations(true).runChecksOnView(checks, view, params)
        } finally {
            ShadowBuild.setFingerprint(fingerprint)
        }
    }

    private fun clip(
        s: CharSequence?,
        max: Int = 70,
    ): String {
        val t =
            s
                ?.toString()
                ?.replace('\n', ' ')
                ?.replace(' ', ' ')
                ?.replace(' ', ' ')
                ?.trim()
                .orEmpty()
        return if (t.length <= max) t else t.take(max - 1) + "…"
    }

    private fun describe(r: AccessibilityViewCheckResult): String {
        val e = r.element ?: return "(window)"
        val cls = e.className?.toString()?.substringAfterLast('.') ?: "?"
        // A container's words are its children's (what TalkBack reads for it).
        val inside = e.selfAndAllDescendants.mapNotNull { d -> d.contentDescription?.toString() ?: d.text?.toString() }.joinToString(" ")
        val label = clip(e.contentDescription?.toString()).ifEmpty { clip(e.text?.toString()) }.ifEmpty { clip(inside) }
        return if (label.isEmpty()) cls else "$cls \"$label\""
    }

    private fun evidence(r: AccessibilityViewCheckResult): String {
        val b = r.element?.boundsInScreen
        val where = if (b != null) " @[${b.left},${b.top},${b.right},${b.bottom}]px" else ""
        return clip(r.getMessage(Locale.US), 400) + where
    }

    /**
     * An ATF result that is not an issue, with the measured reason (the iOS
     * audit's `notAnIssue`). It stays in the report, as a note named
     * `NOT AN ISSUE <id>`, and never in a baseline. Each rule is as narrow as
     * its reason: one check, on the elements the reason is about.
     */
    class NotAnIssue(
        val id: String,
        val reason: String,
        val applies: (AccessibilityViewCheckResult) -> Boolean,
    )

    private fun AccessibilityViewCheckResult.isCheck(name: String) = sourceCheckClass.simpleName == name

    /** Android's own notification template: an `android:` id, or an internal class, inflated and coloured by SystemUI. */
    private fun AccessibilityViewCheckResult.inSystemTemplate(): Boolean {
        val e = element ?: return false
        return e.resourceName?.startsWith("android:id/") == true || e.className?.startsWith("com.android.internal.") == true
    }

    /** In order: a result takes the first rule that explains it (an icon in the system template is the template's). */
    val notAnIssue =
        listOf(
            NotAnIssue(
                "system-template",
                "A11Y-AND-07: ImageContrastCheck, ClassNameCheck and TextSizeCheck on Android's own notification " +
                    "template (an android: id or com.android.internal class: the expand button, NotificationProgressBar, " +
                    "the template's frame). SystemUI draws and colours these, not the app; Robolectric draws the bare template.",
            ) {
                (it.isCheck("ImageContrastCheck") || it.isCheck("ClassNameCheck") || it.isCheck("TextSizeCheck")) &&
                    it.inSystemTemplate()
            },
            NotAnIssue(
                "decorative-image",
                "A11Y-AND-06: ImageContrastCheck on an image hidden from accessibility (importantForAccessibility=no: the " +
                    "widget's wave, boat, route line and dots). WCAG 1.4.11 asks 3:1 of graphics needed to understand the " +
                    "content; these repeat what the words say.",
            ) { it.isCheck("ImageContrastCheck") && it.element?.isImportantForAccessibility == false },
            NotAnIssue(
                "field-outline",
                "A11Y-AND-08: TextContrastCheck on a Compose text field (EditText): ATF's swatch over the whole field " +
                    "takes the field's outline as its text colour. The field's text and placeholder are measured by " +
                    "PIX Text contrast, and its outline by PIX Field outline (3:1).",
            ) { it.isCheck("TextContrastCheck") && it.element?.className?.toString() == "android.widget.EditText" },
        )

    /**
     * The ATF results for one look, as findings (ERROR and WARNING) and notes
     * (INFO, and anything [notAnIssue] explains). NOT_RUN is dropped.
     */
    fun fromAtf(
        screen: String,
        look: String,
        results: List<AccessibilityViewCheckResult>,
    ): Pair<List<Finding>, List<Finding>> {
        fun f(r: AccessibilityViewCheckResult) = Finding(screen, look, "ATF ${r.sourceCheckClass.simpleName}", describe(r), evidence(r))
        val failing = results.filter { it.type == AccessibilityCheckResultType.ERROR || it.type == AccessibilityCheckResultType.WARNING }
        val info = results.filter { it.type == AccessibilityCheckResultType.INFO }
        val (explained, open) = failing.partition { r -> notAnIssue.any { it.applies(r) } }
        val excused =
            explained.map { r ->
                val rule = notAnIssue.first { it.applies(r) }
                val where =
                    r.element
                        ?.resourceName
                        ?.let { " ($it)" }
                        .orEmpty()
                f(r).let { it.copy(check = "NOT AN ISSUE ${rule.id}: ${it.check}", evidence = "${it.evidence}$where. ${rule.reason}") }
            }
        return open.map(::f).distinctBy { it.key } to (info.map(::f) + excused).distinctBy { it.key }
    }

    // ---- Compose semantics ----------------------------------------------------------------

    private fun SemanticsNode.all(): List<SemanticsNode> = listOf(this) + children.flatMap { it.all() }

    /** [root] and its descendants in tree order (depth first): the order the stops are listed in. */
    fun depthFirst(root: SemanticsNode) = root.all()

    private fun SemanticsNode.label(): String {
        val c = config
        val desc = c.getOrNull(SemanticsProperties.ContentDescription).orEmpty().joinToString(" ")
        val text = c.getOrNull(SemanticsProperties.Text).orEmpty().joinToString(" ") { it.text }
        val edit = c.getOrNull(SemanticsProperties.EditableText)?.text.orEmpty()
        return clip(desc.ifEmpty { text }.ifEmpty { edit }, 90)
    }

    private fun SemanticsNode.actionable() =
        SemanticsActions.OnClick in config || SemanticsActions.OnLongClick in config || SemanticsProperties.ToggleableState in config

    /** What TalkBack stops on: a node that says something or does something, in the merged tree. */
    private fun SemanticsNode.isStop() =
        SemanticsProperties.HideFromAccessibility !in config &&
            (actionable() || label().isNotEmpty() || SemanticsProperties.StateDescription in config)

    private fun SemanticsNode.layouts(): List<TextLayoutResult> {
        val get = config.getOrNull(SemanticsActions.GetTextLayoutResult)?.action ?: return emptyList()
        val layouts = mutableListOf<TextLayoutResult>()
        runCatching { get(layouts) }
        return layouts
    }

    private fun stop(
        n: SemanticsNode,
        dp: (Float) -> Int,
    ): String {
        val c = n.config
        val b = n.boundsInRoot
        val extras =
            listOfNotNull(
                c.getOrNull(SemanticsProperties.Role)?.toString(),
                c.getOrNull(SemanticsProperties.StateDescription)?.let { "state=$it" },
                c.getOrNull(SemanticsProperties.ToggleableState)?.let { "toggle=$it" },
                c.getOrNull(SemanticsProperties.Selected)?.let { "selected=$it" },
                c.getOrNull(SemanticsActions.OnClick)?.label?.let { "click=\"$it\"" },
                if (SemanticsProperties.Heading in c) "heading" else null,
                c.getOrNull(SemanticsProperties.LiveRegion)?.let { "live=$it" },
                c.getOrNull(SemanticsProperties.TraversalIndex)?.takeIf { it != 0f }?.let { "traversalIndex=$it" },
                c.getOrNull(SemanticsProperties.PaneTitle)?.let { "pane=\"$it\"" },
                "${dp(b.width)}x${dp(b.height)}dp",
            )
        return "\"${n.label()}\" (${extras.joinToString(", ")})"
    }

    /** The semantics checks on the merged tree (what TalkBack is given) and the unmerged text, for one look. */
    @Suppress("CyclomaticComplexMethod", "LongMethod") // One pass, one rule per branch, each named in its finding.
    fun semantics(
        screen: String,
        look: Look,
        root: SemanticsNode,
        unmerged: SemanticsNode,
        density: Float,
    ): Triple<List<Finding>, List<Finding>, List<String>> {
        val findings = mutableListOf<Finding>()
        val notes = mutableListOf<Finding>()
        val stops = mutableListOf<String>()
        val rootWidth = root.size.width

        fun dp(px: Float) = (px / density).roundToInt()

        fun finding(
            check: String,
            node: String,
            evidence: String,
        ) {
            findings += Finding(screen, look.name, check, node, evidence)
        }
        for (n in root.all().drop(1)) {
            val c = n.config
            val label = n.label()
            val b = n.boundsInRoot
            if (n.isStop()) stops += stop(n, ::dp)
            if (n.actionable() && label.isEmpty() && SemanticsProperties.StateDescription !in c) {
                finding("SEM Unlabelled action", "at ${dp(b.left)},${dp(b.top)}dp", "an action with no words: ${stop(n, ::dp)}")
            }
            if (SemanticsActions.OnClick in c && SemanticsProperties.Role !in c && SemanticsProperties.ToggleableState !in c) {
                // Not wrong by itself (a link, a panel), but TalkBack says only "double-tap to activate".
                notes +=
                    Finding(screen, look.name, "SEM Action without role", "\"$label\"", "click=\"${c[SemanticsActions.OnClick].label}\"")
            }
            if (SemanticsProperties.ProgressBarRangeInfo in c) {
                finding("SEM Progress semantics", "\"$label\"", "${c[SemanticsProperties.ProgressBarRangeInfo]}")
            }
            if (b.width > 0 && (b.left < -1f || b.right > rootWidth + 1f)) {
                finding("SEM Off the side", "\"$label\"", "x ${dp(b.left)}..${dp(b.right)}dp of ${dp(rootWidth.toFloat())}dp")
            }
            c.getOrNull(SemanticsProperties.LiveRegion)?.let {
                notes += Finding(screen, look.name, "SEM Live region", "\"$label\"", "$it")
            }
        }
        // Truncation: a text whose layout ellipsized or ran out of lines. (Not didOverflowWidth: Compose reports it for
        // every single-line text measured at its intrinsic width, which cuts nothing.)
        for (n in unmerged.all()) {
            for (l in n.layouts()) {
                val ellipsized = (0 until l.lineCount).any { l.isLineEllipsized(it) }
                val cut = l.multiParagraph.didExceedMaxLines
                if (ellipsized || cut) {
                    finding(
                        if (ellipsized) "SEM Truncated text" else "SEM Text cut at its last line",
                        "\"${clip(l.layoutInput.text.text, 90)}\"",
                        "${l.lineCount} line(s) in ${dp(l.size.width.toFloat())}x${dp(l.size.height.toFloat())}dp",
                    )
                }
            }
        }
        return Triple(findings.distinctBy { it.key }, notes.distinctBy { it.key }, stops)
    }

    /**
     * Contrast on the pixels (WCAG 1.4.3 and 1.4.11): each visible text's box,
     * its background and dominant foreground as ATF's ContrastSwatch finds them;
     * and each icon-only control's box at 3:1. Text hidden from TalkBack (the
     * track's label) is still read by eyes, so it is measured too.
     */
    @Suppress(
        "LongParameterList", // The look's two trees, its pixels and their density: one measurement.
        "LongMethod",
        "CyclomaticComplexMethod",
        "ReturnCount",
        "LoopWithTooManyJumpStatements", // Each skip is a node the rule doesn't apply to, said where it's skipped.
    )
    fun contrast(
        screen: String,
        look: Look,
        root: SemanticsNode,
        unmerged: SemanticsNode,
        pixels: Bitmap,
        density: Float,
    ): Pair<List<Finding>, List<Finding>> {
        val findings = mutableListOf<Finding>()
        var lowest: Finding? = null
        var lowestMargin = Double.MAX_VALUE
        val image = BitmapImage(pixels)
        val fields = mutableListOf<Finding>()

        fun ratioIn(n: SemanticsNode): Triple<Double, Int, Int>? {
            val b = n.boundsInWindow
            val left = b.left.roundToInt().coerceAtLeast(0)
            val top = b.top.roundToInt().coerceAtLeast(0)
            val right = b.right.roundToInt().coerceAtMost(pixels.width)
            val bottom = b.bottom.roundToInt().coerceAtMost(pixels.height)
            if (right - left < 4 || bottom - top < 4) return null
            val swatch = ContrastSwatch(image.crop(left, top, right - left, bottom - top), false)
            val i = swatch.contrastRatios.indices.maxByOrNull { swatch.contrastRatios[it] } ?: return null
            return Triple(swatch.contrastRatios[i], swatch.foregroundColors[i], swatch.backgroundColor)
        }

        fun hex(c: Int) = ContrastUtils.colorToHexString(c).uppercase()
        for (n in unmerged.all()) {
            val text =
                n.config
                    .getOrNull(SemanticsProperties.Text)
                    ?.joinToString(" ") { it.text }
                    ?.trim()
                    .orEmpty()
            if (text.isEmpty()) continue
            val style =
                n
                    .layouts()
                    .firstOrNull()
                    ?.layoutInput
                    ?.style
            val sp = style?.fontSize?.takeIf { it.type == TextUnitType.Sp }?.value ?: 0f
            val bold = (style?.fontWeight ?: FontWeight.Normal) >= FontWeight.Bold
            val large = sp >= 18f || (bold && sp >= 14f)
            val need = if (large) LARGE_MIN else TEXT_MIN
            val (ratio, fg, bg) = ratioIn(n) ?: continue
            val f =
                Finding(
                    screen,
                    look.name,
                    "PIX Text contrast",
                    "\"${clip(text, 90)}\"",
                    "%.2f:1, needs %.1f:1 (%s%s sp): %s on %s".format(
                        Locale.US,
                        ratio,
                        need,
                        if (bold) "bold " else "",
                        sp.roundToInt(),
                        hex(fg),
                        hex(bg),
                    ),
                )
            if (ratio < need - SLACK) findings += f
            if (ratio - need < lowestMargin) {
                lowestMargin = ratio - need
                lowest = f.copy(check = "PIX Lowest text contrast")
            }
        }
        for (n in root.all().drop(1)) {
            val c = n.config
            // An icon button: a described control with no text of its own, icon-sized, wholly in the window.
            val b = n.boundsInWindow
            val icon = b.width / density <= ICON_MAX_DP && b.height / density <= ICON_MAX_DP && b.bottom <= pixels.height
            val iconOnly = SemanticsProperties.Text !in c && SemanticsProperties.ContentDescription in c && icon
            if (!(n.actionable() && iconOnly)) continue
            if (c.getOrNull(SemanticsProperties.TestTag) == RAIL_ELEMENT_TAG) {
                // A11Y-AND-10: the rail's elements are 48 dp boxes that are mostly the wave.
                fields +=
                    Finding(
                        screen,
                        look.name,
                        "NOT AN ISSUE rail-glyph: PIX Control contrast",
                        "\"${n.label()}\"",
                        "A11Y-AND-10: a rail element's 48 dp box is mostly the wave (`sea`, decorative); its glyph is " +
                            "`ink` or `ink2` on `panel` (5.1:1 and up, tokens.md), too small for the swatch to pick.",
                    )
                continue
            }
            val (ratio, fg, bg) = ratioIn(n) ?: continue
            if (ratio < LARGE_MIN - SLACK) {
                findings +=
                    Finding(
                        screen,
                        look.name,
                        "PIX Control contrast",
                        "\"${n.label()}\"",
                        "%.2f:1, needs 3:1: %s on %s, %dx%ddp".format(
                            Locale.US,
                            ratio,
                            hex(fg),
                            hex(bg),
                            (b.width / density).roundToInt(),
                            (b.height / density).roundToInt(),
                        ),
                    )
            }
        }
        // A text field's outline is its only edge (1.4.11, 3:1): a strip across its leading edge, mid-height, holds
        // the page outside, the outline and the empty field inside, so the swatch is the outline against the page.
        for (n in root.all().drop(1)) {
            if (SemanticsActions.SetText !in n.config) continue
            val b = n.boundsInWindow
            val x = (b.left - 2 * density).roundToInt().coerceAtLeast(0)
            val y = ((b.top + b.bottom) / 2 - 2 * density).roundToInt()
            val w = (6 * density).roundToInt()
            val h = (4 * density).roundToInt()
            if (y < 0 || x + w > pixels.width || y + h > pixels.height) continue
            val swatch = ContrastSwatch(image.crop(x, y, w, h), false)
            val ratio = swatch.contrastRatios.maxOrNull() ?: continue
            val f =
                Finding(
                    screen,
                    look.name,
                    "PIX Field outline",
                    "\"${n.label()}\"",
                    "%.2f:1, needs 3:1: %s on %s".format(
                        Locale.US,
                        ratio,
                        hex(swatch.foregroundColors[swatch.contrastRatios.indexOf(ratio)]),
                        hex(swatch.backgroundColor),
                    ),
                )
            if (ratio < LARGE_MIN - SLACK) findings += f else fields += f
        }
        return findings.distinctBy { it.key } to (listOfNotNull(lowest) + fields.distinctBy { it.key })
    }

    /**
     * TalkBack "on" for Compose, as on a device with a screen reader running
     * (the accessibility manager reports it enabled, with touch exploration).
     */
    fun screenReaderOn() {
        val am = ApplicationProvider.getApplicationContext<Context>().getSystemService(AccessibilityManager::class.java)
        Shadows.shadowOf(am).setEnabled(true)
        Shadows.shadowOf(am).setTouchExplorationEnabled(true)
    }

    /** The window's pixels: [view]'s whole window drawn into a bitmap (Robolectric's native graphics). */
    fun screenOf(view: View): Bitmap {
        val root = view.rootView
        return Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888).also { root.draw(Canvas(it)) }
    }

    private fun savePixels(
        name: String,
        pixels: Bitmap,
    ) {
        val dir = System.getProperty("whenboat.a11yPixels") ?: System.getenv("WHENBOAT_A11Y_PIXELS") ?: return
        File(dir).mkdirs()
        File(dir, "$name.png").outputStream().use { pixels.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    /**
     * Shows [content] in each look ([looks] by default) and audits it: ATF, the
     * Compose semantics checks and the pixel contrast. [extra] adds the
     * screen's own rules for a look (one from motion-accessibility.md, say).
     * [dialog]: audit the topmost window (a dialog) instead of the activity's.
     */
    fun compose(
        compose: ComposeContentTestRule,
        screen: String,
        looks: List<Look> = this.looks,
        highContrast: Boolean = false,
        dialog: Boolean = false,
        extra: (Look) -> List<Finding> = { emptyList() },
        content: @Composable () -> Unit,
    ): Result {
        var look by mutableStateOf(looks.first())
        screenReaderOn()
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, look.fontScale)) {
                WhenBoatTheme(dark = look.dark, highContrast = highContrast) { content() }
            }
        }
        val findings = mutableListOf<Finding>()
        val notes = mutableListOf<Finding>()
        val stops = linkedMapOf<String, List<String>>()
        for (l in looks) {
            look = l
            compose.waitForIdle()

            // A dialog (the route picker, licenses) is a window of its own: the last root.
            fun root(unmerged: Boolean) =
                if (dialog) {
                    compose.onAllNodes(isRoot(), useUnmergedTree = unmerged).fetchSemanticsNodes().last()
                } else {
                    compose.onRoot(useUnmergedTree = unmerged).fetchSemanticsNode()
                }
            val node = root(false)
            val unmerged = root(true)
            val view = (node.root as ViewRootForTest).view
            val pixels = screenOf(view)
            savePixels("$screen-${l.name}", pixels)
            val (f, n) = fromAtf(screen, l.name, atf(view, pixels))
            findings += f
            notes += n
            val density = view.resources.displayMetrics.density
            val (sf, sn, st) = semantics(screen, l, node, unmerged, density)
            findings += sf
            notes += sn
            stops[l.name] = st
            val (cf, cn) = contrast(screen, l, node, unmerged, pixels, density)
            findings += cf
            notes += cn
            findings += extra(l)
        }
        return Result(findings, notes, stops)
    }

    /**
     * A View hierarchy (a widget, a notification) shown alone in a fresh
     * activity at [widthPx] by [heightPx] (null: its own height) on
     * [background], drawn, and audited with ATF. ATF needs the views attached
     * to a window; the activity is made after the look's qualifiers are set.
     */
    fun view(
        screen: String,
        look: String,
        widthPx: Int,
        heightPx: Int?,
        background: Int? = null,
        make: (Context) -> View,
    ): Result {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        val frame = FrameLayout(activity)
        background?.let { frame.setBackgroundColor(it) }
        val view = make(activity)
        frame.addView(view, FrameLayout.LayoutParams(widthPx, heightPx ?: FrameLayout.LayoutParams.WRAP_CONTENT))
        activity.setContentView(frame, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        Shadows.shadowOf(Looper.getMainLooper()).idle()
        val bitmap = screenOf(view)
        savePixels("$screen-$look", Bitmap.createBitmap(bitmap, 0, 0, maxOf(1, view.width), maxOf(1, view.height)))
        val (f, n) = fromAtf(screen, look, atf(view, bitmap))
        return Result(f, n)
    }

    // ---- The baseline -------------------------------------------------------------------------

    /**
     * The documented, still-open failures of one flavor. [check] compares a
     * screen's findings with its lines; [close] (from @AfterClass) writes the
     * report and, when recording, the new baseline.
     */
    class Baseline(
        private val file: File,
        private val flavor: String,
    ) {
        private val recording = System.getenv("WHENBOAT_A11Y_RECORD") == "1"
        private val header =
            "# The accessibility audit's known failures ($flavor), written by AccessibilityAudit (WHENBOAT_A11Y_RECORD=1).\n" +
                "# One line per finding: screen | look | check | node  # evidence (not compared). Each is an open item in\n" +
                "# docs/testing.md, \"Accessibility audit (Android)\": fix it, then take its lines out.\n"
        private val known: List<String> =
            if (file.isFile) file.readLines().filter { it.isNotBlank() && !it.startsWith("#") } else emptyList()
        private val seen = linkedMapOf<String, Result>()

        private fun keyOf(line: String) = line.substringBefore("  # ").trim()

        fun check(
            screen: String,
            result: Result,
        ) {
            seen[screen] = result
            if (recording) return
            val expected = known.filter { keyOf(it).startsWith("$screen | ") }.map(::keyOf).toSet()
            val actual = result.findings.map { it.key }.toSet()
            val new = result.findings.filter { it.key !in expected }
            val gone = expected - actual
            if (new.isNotEmpty() || gone.isNotEmpty()) {
                fail(
                    buildString {
                        append("Accessibility audit of \"$screen\" differs from ${file.path}.\n")
                        if (new.isNotEmpty()) append("New failures (fix them, or document them in the baseline):\n")
                        new.forEach { append("  + ${it.line}\n") }
                        if (gone.isNotEmpty()) append("No longer found (fixed? take them out of the baseline):\n")
                        gone.forEach { append("  - $it\n") }
                        append("Re-record with WHENBOAT_A11Y_RECORD=1 and review the diff.")
                    },
                )
            }
        }

        fun close(report: File) {
            report.parentFile.mkdirs()
            report.writeText(
                buildString {
                    append("# Accessibility audit, $flavor\n\n")
                    for ((screen, r) in seen) {
                        append("## $screen\n\nFailures (${r.findings.size}):\n\n")
                        r.findings.forEach { append("- ${it.look} | ${it.check} | ${it.node} — ${it.evidence}\n") }
                        append("\nNotes (${r.notes.size}):\n\n")
                        r.notes.forEach { append("- ${it.look} | ${it.check} | ${it.node} — ${it.evidence}\n") }
                        for ((look, stops) in r.stops) {
                            append("\nTalkBack stops, $look (${stops.size}, tree order):\n\n")
                            stops.forEachIndexed { i, s -> append("${i + 1}. $s\n") }
                        }
                        append('\n')
                    }
                },
            )
            if (!recording) return
            // Keep the lines of screens this run didn't audit (a filtered run); replace the rest.
            val kept = known.filter { keyOf(it).substringBefore(" | ") !in seen.keys }
            val lines = kept + seen.values.flatMap { r -> r.findings.map { it.line } }
            file.parentFile.mkdirs()
            file.writeText(header + lines.distinct().sorted().joinToString("\n") + "\n")
        }
    }
}
