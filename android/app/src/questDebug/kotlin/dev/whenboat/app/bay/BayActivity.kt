// The tabletop Bay on a Quest, a table with a model at each reported boat and a panel of controls.
// Rules: docs/design/studies/bay/README.md.

@file:Suppress("MagicNumber") // Sizes in metres and dp, light and vector components, and degrees.

package dev.whenboat.app.bay

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Intent
import android.os.Bundle
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import com.meta.spatial.compose.ComposeFeature
import com.meta.spatial.compose.composePanel
import com.meta.spatial.core.Entity
import com.meta.spatial.core.Pose
import com.meta.spatial.core.Quaternion
import com.meta.spatial.core.SpatialFeature
import com.meta.spatial.core.Vector3
import com.meta.spatial.runtime.ReferenceSpace
import com.meta.spatial.toolkit.AppSystemActivity
import com.meta.spatial.toolkit.Mesh
import com.meta.spatial.toolkit.MeshCollision
import com.meta.spatial.toolkit.Panel
import com.meta.spatial.toolkit.PanelRegistration
import com.meta.spatial.toolkit.Scale
import com.meta.spatial.toolkit.Transform
import com.meta.spatial.vr.VRFeature
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.MainActivity
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.R
import dev.whenboat.app.data.fetchVessels
import dev.whenboat.app.graph
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.clockTime
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

class BayActivity : AppSystemActivity() {
    private val scope = CoroutineScope(Dispatchers.Main)
    private var polling: Job? = null
    private var bay by mutableStateOf<Bay?>(null)
    private var selected by mutableStateOf<String?>(null)
    private var format by mutableStateOf(ClockFormat.H12)
    private val models = mutableMapOf<String, Pair<String, Entity>>()
    private var ready = false
    private var animator: ValueAnimator? = null
    private val moving = mutableMapOf<String, (Float) -> BoatPose>()
    private var fraction = 1f

    override fun registerFeatures(): List<SpatialFeature> = listOf(VRFeature(this), ComposeFeature())

    override fun registerPanels() =
        listOf(
            PanelRegistration(R.id.bay_controls) {
                config {
                    layoutWidthInDp = 640f
                    layoutHeightInDp = 280f
                    width = .96f
                    height = BayLayout.PANEL_HEIGHT
                    themeResourceId = R.style.Theme_WhenBoat
                }
                composePanel { setContent { WhenBoatTheme { Controls() } } }
            },
        )

    override fun onSceneReady() {
        super.onSceneReady()
        scene.setReferenceSpace(ReferenceSpace.LOCAL)
        scene.setLightingEnvironment(Vector3(.65f), Vector3(2f), Vector3(-1f, -3f, 2f), .25f)
        scene.enableHolePunching(true)
        Entity.create(Panel(R.id.bay_controls), Transform(Pose(Vector3(0f, BayLayout.PANEL_Y, BayLayout.PANEL_Z))))
        model("map", "bay", Vector3(0f, BayLayout.TABLE_Y, BayLayout.TABLE_Z), 1f)
        ready = true
        updateModels()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        selected = intent.pickedBoat()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        selected = intent.pickedBoat()
        if (ready) updateModels()
    }

    override fun onResume() {
        super.onResume()
        polling =
            scope.launch {
                graph.profile.collectLatest { profile ->
                    show(null)
                    if (profile.kind != ProfileKind.Live) return@collectLatest
                    val settings = profile.settingsNow()
                    format = graph.clockFormat(settings)
                    while (true) {
                        val doc = fetchVessels(graph.api, BuildConfig.REGION)
                        ensureActive()
                        show(project(doc, profile.now()), settings.waveMotion)
                        delay(15_000L)
                    }
                }
            }
    }

    override fun onPause() {
        polling?.cancel()
        show(null)
        super.onPause()
    }

    override fun onSpatialShutdown() {
        ready = false
        stopGlides()
        models.clear()
        super.onSpatialShutdown()
    }

    override fun onDestroy() {
        stopGlides()
        scope.cancel()
        super.onDestroy()
    }

    private fun stopGlides() {
        animator?.cancel()
        animator = null
        moving.clear()
        fraction = 1f
    }

    // One step per state the table can be in, and a loop that skips a boat with nowhere to glide from or to.
    @Suppress("CyclomaticComplexMethod", "LoopWithTooManyJumpStatements")
    private fun show(
        next: Bay?,
        motion: Boolean = false,
    ) {
        stopGlides()
        if (ready && motion && ValueAnimator.areAnimatorsEnabled()) {
            val previous = bay?.markers.orEmpty().associateBy { it.boat.id }
            for (m in next?.markers.orEmpty()) {
                val from = previous[m.boat.id] ?: continue
                moving[m.boat.id] = glide(from, m) ?: continue
            }
        }
        bay = next
        val boats = next?.markers.orEmpty()
        if (boats.isNotEmpty() && boats.none { it.boat.id == selected }) {
            selected = (boats.find { it.model == "woodstock" } ?: boats.first()).boat.id
        }
        if (moving.isNotEmpty()) fraction = 0f
        if (ready) updateModels()
        if (moving.isNotEmpty()) {
            animator =
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 1200L
                    addUpdateListener {
                        fraction = it.animatedFraction
                        for ((id, move) in moving) {
                            val pose = move(fraction)
                            val asset = models["boat/$id"]?.first ?: continue
                            placeBoat(id, asset, pose)
                        }
                        if (fraction == 1f) moving.clear()
                    }
                    start()
                }
        }
    }

    private fun model(
        key: String,
        asset: String,
        position: Vector3,
        size: Float,
        heading: Float = 0f,
    ) {
        val transform = Transform(Pose(position, Quaternion(0f, heading, 0f)))
        val old = models[key]
        if (old?.first == asset) {
            old.second.setComponent(transform)
            return
        }
        old?.second?.destroy()
        val mesh = Mesh("apk:///bay/$asset.glb".toUri(), hittable = MeshCollision.NoCollision)
        models[key] = asset to Entity.create(mesh, transform, Scale(Vector3(size)))
    }

    private fun placeBoat(
        id: String,
        asset: String,
        pose: BoatPose,
    ) {
        val z = BayLayout.TABLE_Z + pose.north
        model("boat/$id", asset, Vector3(pose.east, BayLayout.TABLE_Y + .003f, z), .027f, pose.heading)
        if (id == selected) model("highlight", "selection", Vector3(pose.east, BayLayout.TABLE_Y + .002f, z), .68f)
    }

    private fun updateModels() {
        val keep = mutableSetOf("map")
        for (m in bay?.markers.orEmpty()) {
            val id = m.boat.id
            placeBoat(id, m.model, moving[id]?.invoke(fraction) ?: m.pose())
            keep.add("boat/$id")
            if (id == selected) {
                model("detail", m.model, Vector3(0f, BayLayout.DETAIL_Y, BayLayout.DETAIL_Z), BayLayout.DETAIL_LENGTH, 115f)
                keep.addAll(listOf("highlight", "detail"))
            }
        }
        (models.keys - keep).forEach { models.remove(it)?.second?.destroy() }
    }

    @Composable
    private fun Controls() {
        val boats = bay?.markers.orEmpty()
        val title = stringResource(R.string.live_title)
        val index = boats.indexOfFirst { it.boat.id == selected }
        val boat = boats.getOrNull(index)?.boat
        Column(
            Modifier
                .fillMaxSize()
                .semantics { paneTitle = title }
                .background(WB.colors.bg)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (boat != null) {
                Text(boat.name, style = WB.type.headline, color = WB.colors.ink)
                val time = clockTime(parseInstant(boat.observedAt), "America/Los_Angeles", format)
                val speed = boat.speedKnots?.let { stringResource(R.string.live_knots, it.roundToInt()) }
                Text(listOfNotNull(boat.trip?.routeName, speed, time).joinToString(" · "), color = WB.colors.ink)
            } else {
                Text(stringResource(if (bay == null) R.string.live_unavailable else R.string.live_none), color = WB.colors.ink)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TextButton(onClick = ::returnToPanel) { Text(stringResource(R.string.back)) }
                if (boat != null) {
                    for (step in listOf(-1, 1)) {
                        val target = boats[(index + step + boats.size) % boats.size].boat
                        Button(enabled = boats.size > 1, onClick = {
                            selected = target.id
                            if (ready) updateModels()
                        }) { Text(if (step < 0) "‹  ${target.name}" else "${target.name}  ›") }
                    }
                }
            }
            bay?.attribution?.let { Text(it, style = WB.type.footnote, color = WB.colors.ink2) }
            Text(stringResource(R.string.bay_credit), style = WB.type.footnote, color = WB.colors.ink2)
        }
    }

    // CATEGORY_HOME targets the system launcher. The panel pending intent is explicit.
    @SuppressLint("UnsafeImplicitIntentLaunch")
    private fun returnToPanel() {
        val panel =
            Intent(this, MainActivity::class.java).apply {
                action = Intent.ACTION_MAIN
                addCategory("com.oculus.intent.category.2D")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }
        val pending = PendingIntent.getActivity(this, 0, panel, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        startActivity(
            Intent(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_HOME)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                .putExtra("extra_launch_in_home_pending_intent", pending),
        )
        finish()
    }
}
