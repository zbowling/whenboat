// Draws the 3D Bay with Filament, from the land, the water and the sky to the boats and their
// shadows. Rules: docs/design/studies/bay/README.md.

@file:Suppress("MagicNumber") // Vector components, texture sizes and the look's own numbers.

package dev.whenboat.app.ui.bay

import android.content.Context
import android.graphics.Bitmap
import android.view.Surface
import android.view.SurfaceView
import com.google.android.filament.Box
import com.google.android.filament.Camera
import com.google.android.filament.ColorGrading
import com.google.android.filament.Engine
import com.google.android.filament.EntityManager
import com.google.android.filament.Fence
import com.google.android.filament.Filament
import com.google.android.filament.IndexBuffer
import com.google.android.filament.IndirectLight
import com.google.android.filament.LightManager
import com.google.android.filament.Material
import com.google.android.filament.MaterialInstance
import com.google.android.filament.RenderableManager
import com.google.android.filament.SwapChain
import com.google.android.filament.SwapChainFlags
import com.google.android.filament.Texture
import com.google.android.filament.TextureSampler
import com.google.android.filament.ToneMapper
import com.google.android.filament.VertexBuffer
import com.google.android.filament.VertexBuffer.AttributeType
import com.google.android.filament.VertexBuffer.VertexAttribute
import com.google.android.filament.View
import com.google.android.filament.Viewport
import com.google.android.filament.android.UiHelper
import dev.whenboat.core.model.BusyDoc
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.nio.ByteBuffer
import java.time.Instant
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** The renderer with the models on the GPU; null when Filament can't draw here. */
internal suspend fun bayRenderer(
    context: Context,
    models: BayModels,
): BayRenderer? =
    runCatching {
        Filament.init()
        val ready =
            withContext(Dispatchers.Default) {
                val shape = { mesh: BayMesh, land: Boolean -> BayShape(mesh, models.pack.glow, models.pack.lights(mesh.name), land) }
                val asset = { name: String ->
                    val bytes = context.assets.open(name).use { it.readBytes() }
                    direct(bytes.size) { it.put(bytes) }
                }
                Ready(
                    models.land.map { shape(it, true) },
                    models.fleet.values.map { shape(it, false) },
                    asset("bay/waves.bin"),
                    listOf("land", "town", "water", "backdrop", "lamp").associateWith { asset("materials/$it.filamat") },
                    // Without them the lots stay empty ground.
                    BayLots.read(context.text("bay/lots.json"), context.text("bay/cars.json")),
                )
            }
        FilamentBay(Engine.Builder().backend(Engine.Backend.OPENGL).build(), ready, models.kept)
    }.onFailure {
        // The rider left while the map loaded: the next visit loads it again.
        if (it is CancellationException) throw it
    }.getOrNull()

private fun Context.text(name: String) = assets.open(name).use { it.readBytes().decodeToString() }

private class Ready(
    val land: List<BayShape>,
    val fleet: List<BayShape>,
    val waves: ByteBuffer,
    val materials: Map<String, ByteBuffer>,
    val lots: BayLots?,
)

/**
 * Draws the 3D Bay with Filament: the light of the hour, shadows, water, clouds,
 * and the lamps after dark, as `BayEngine` does on Apple and the web board's
 * three.js view does (web/src/lib/client/bay-look.ts).
 */
@Suppress("TooManyFunctions") // One for each thing it hands to Filament.
private class FilamentBay(
    private val engine: Engine,
    ready: Ready,
    private val models: BayKept,
) : BayRenderer {
    /**
     * A model on the GPU. It keeps nothing of its [BayShape] but the parts: Android counts a direct buffer as the
     * app's own memory, and the city's would fill it.
     */
    @Suppress("LongParameterList")
    private class Model(
        val vertices: VertexBuffer,
        val indices: IndexBuffer,
        val name: String,
        val land: Boolean,
        val parts: List<BayShape.Part>,
        val lamps: Lamps?,
        /** What its walls are is known. */
        val fronts: Boolean,
    ) {
        class Lamps(
            val vertices: VertexBuffer,
            val indices: IndexBuffer,
            val count: Int,
        )
    }

    /** A model on the map: a layer of the land, or a boat. */
    private class Copy(
        val entities: IntArray,
        val lights: IntArray,
        val lamps: List<MaterialInstance>,
    ) {
        var shown = true
    }

    /** A lot on the map: the cars in it, and the minute they were last counted in. */
    private class Parked {
        var minute: Long? = null
        var cars: Pair<Int, Int>? = null
        var drawn: Pair<Model, Copy>? = null
        var counting = false
    }

    private val renderer = engine.createRenderer()
    private val patience = BayPatience()
    private val scene = engine.createScene()
    private val view = engine.createView()
    private val camera = engine.createCamera(EntityManager.get().create())

    /** Everything drawn, and every instance of a material, to free at the end. */
    private val things = mutableListOf<Int>()
    private val looks = mutableListOf<MaterialInstance>()
    private val materials = ready.materials.mapValues { (_, b) -> Material.Builder().payload(b, b.remaining()).build(engine) }
    private val land = instance("land")
    private val town = instance("town")
    private val boat = instance("land").apply { setParameter("own", 1f) }
    private val ring =
        instance("land").apply {
            setParameter("own", 2f)
            // Over the land whatever its height, and no boat is hidden behind it.
            setDepthCulling(false)
            setDepthWrite(false)
        }
    private val water = instance("water")
    private val behind = instance("backdrop")
    private val sun = EntityManager.get().create()
    private val shadows =
        LightManager.ShadowOptions().apply {
            mapSize = 2048
            constantBias = 0.004f
        }
    private val mirror =
        Texture
            .Builder()
            .width(SKY)
            .height(SKY)
            .levels(SKY_LEVELS)
            .sampler(Texture.Sampler.SAMPLER_CUBEMAP)
            .format(Texture.InternalFormat.R11F_G11F_B10F)
            .build(engine)
    private var ambient: IndirectLight? = null
    private var lit: Pair<Long, BayLight>? = null
    override var picked = MapLight.Day
        set(value) {
            if (field != value) lit = null
            field = value
        }
    private var drawn: BayLight? = null

    /** The ferry lots seen up close, each with its cars. */
    private val lots = ready.lots
    private val parked = mutableMapOf<BayLots.Lot, Parked>()
    override var riders: BusyDoc? = null
        set(value) {
            if (field != value) parked.values.forEach { it.minute = null }
            field = value
        }

    /** The land's layers, and as many copies of each boat as were ever needed at once. */
    private val layers: Map<String, Copy>
    private val fleet: Map<String, Model>
    private val boats = mutableMapOf<String, MutableList<Copy>>()

    /** The scanned city, whose models are read as the view needs them. */
    private val city = mutableMapOf<BayCity.Piece, Pair<Model, Copy>>()
    private val shelf = BayShelf(ROOM)
    private val reading = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    /** Asks the view for another frame. */
    private var changed: () -> Unit = {}

    private var chain: SwapChain? = null
    private var helper: UiHelper? = null
    private var on: SurfaceView? = null

    /** Passed once the GPU has finished the view's first frame. */
    private var first: Fence? = null
    private var width = 0
    private var height = 0

    init {
        view.scene = scene
        view.camera = camera
        camera.setExposure(1f)
        options()
        ripples(ready.waves)
        LightManager
            .Builder(LightManager.Type.DIRECTIONAL)
            .castShadows(true)
            .shadowOptions(shadows)
            .build(engine, sun)
        scene.addEntity(sun)
        backdrop()
        layers = ready.land.associate { it.name to copy(model(it)) }
        fleet = ready.fleet.associate { it.name to model(it) }
        models.detail?.onArrival = { changed() }
    }

    private fun instance(name: String) = materials.getValue(name).createInstance().also(looks::add)

    /** Soft shadows, the lamps' glow and smooth edges. */
    private fun options() {
        view.shadowType = View.ShadowType.PCF
        view.multiSampleAntiAliasingOptions =
            View.MultiSampleAntiAliasingOptions().apply {
                enabled = true
                sampleCount = 4
            }
        view.antiAliasing = View.AntiAliasing.NONE
        view.bloomOptions =
            View.BloomOptions().apply {
                enabled = true
                strength = 0.12f
            }
        view.colorGrading = ColorGrading.Builder().toneMapper(ToneMapper.Linear()).build(engine)
    }

    private fun ripples(waves: ByteBuffer) {
        val tile =
            Texture
                .Builder()
                .width(WAVES)
                .height(WAVES)
                .levels(9)
                .format(Texture.InternalFormat.RGBA8)
                .usage(Texture.Usage.DEFAULT or Texture.Usage.GEN_MIPMAPPABLE)
                .build(engine)
        tile.setImage(engine, 0, Texture.PixelBufferDescriptor(waves, Texture.Format.RGBA, Texture.Type.UBYTE))
        tile.generateMipmaps(engine)
        val repeat =
            TextureSampler(TextureSampler.MinFilter.LINEAR_MIPMAP_LINEAR, TextureSampler.MagFilter.LINEAR, TextureSampler.WrapMode.REPEAT)
        repeat.anisotropy = 4f
        water.setParameter("waves", tile, repeat)
    }

    /** The mist and the sky behind it all. */
    private fun backdrop() {
        val corners = floatArrayOf(-1f, -1f, 1f, 3f, -1f, 1f, -1f, 3f, 1f)
        val v =
            buffer(
                3,
                listOf(direct(36) { b -> corners.forEach(b::putFloat) }),
            ) { attribute(VertexAttribute.POSITION, 0, AttributeType.FLOAT3) }
        val order = indices(3, direct(12) { b -> for (k in 0..2) b.putInt(k) })
        scene.addEntity(
            entity(v, order, 0, 3, behind) {
                culling(false).priority(0).castShadows(false).receiveShadows(false)
            },
        )
    }

    private fun buffer(
        count: Int,
        data: List<ByteBuffer>,
        attributes: VertexBuffer.Builder.() -> Unit,
    ) = VertexBuffer.Builder().vertexCount(count).bufferCount(data.size).apply(attributes).build(engine).also { v ->
        data.forEachIndexed { i, b -> v.setBufferAt(engine, i, b) }
    }

    private fun indices(
        count: Int,
        order: ByteBuffer,
    ) = IndexBuffer
        .Builder()
        .indexCount(count)
        .bufferType(IndexBuffer.Builder.IndexType.UINT)
        .build(engine)
        .apply { setBuffer(engine, order) }

    @Suppress("LongParameterList")
    private fun entity(
        vertices: VertexBuffer,
        order: IndexBuffer,
        offset: Int,
        count: Int,
        material: MaterialInstance,
        options: RenderableManager.Builder.() -> Unit,
    ): Int {
        val e = EntityManager.get().create()
        RenderableManager
            .Builder(1)
            .geometry(0, RenderableManager.PrimitiveType.TRIANGLES, vertices, order, offset, count)
            .material(0, material)
            .apply(options)
            .build(engine, e)
        things += e
        return e
    }

    private fun model(s: BayShape): Model {
        val vertices =
            buffer(s.vertices, listOfNotNull(s.at, s.turn, s.color, s.spots, s.facts)) {
                attribute(VertexAttribute.POSITION, 0, AttributeType.FLOAT3)
                attribute(VertexAttribute.TANGENTS, 1, AttributeType.SHORT4).normalized(VertexAttribute.TANGENTS)
                attribute(VertexAttribute.COLOR, 2, AttributeType.UBYTE4).normalized(VertexAttribute.COLOR)
                if (s.spots != null) {
                    attribute(VertexAttribute.CUSTOM0, 3, AttributeType.SHORT4)
                    attribute(VertexAttribute.CUSTOM1, 4, AttributeType.UBYTE4)
                }
            }
        val lamps =
            s.lamps?.let { l ->
                val squares =
                    buffer(l.vertices, listOf(l.at, l.tint, l.corner, l.size)) {
                        attribute(VertexAttribute.POSITION, 0, AttributeType.FLOAT3)
                        attribute(VertexAttribute.COLOR, 1, AttributeType.UBYTE4).normalized(VertexAttribute.COLOR)
                        attribute(VertexAttribute.UV0, 2, AttributeType.FLOAT2)
                        attribute(VertexAttribute.CUSTOM0, 3, AttributeType.FLOAT2)
                    }
                Model.Lamps(squares, indices(l.count, l.order), l.count)
            }
        return Model(vertices, indices(s.count, s.order), s.name, s.land, s.parts, lamps, s.spots != null)
    }

    private fun copy(m: Model): Copy {
        val flat = m.name == BayPack.RING
        val entities =
            m.parts.map { p ->
                val paint =
                    when {
                        p.water -> water
                        m.fronts -> town
                        m.land -> land
                        flat -> ring
                        else -> boat
                    }
                entity(m.vertices, m.indices, p.offset, p.count, paint) {
                    boundingBox(p.box)
                        .castShadows(!p.water && !flat)
                        .receiveShadows(!flat)
                        .priority(4)
                        .culling(m.land)
                    channel(
                        if (flat) {
                            RING_CHANNEL
                        } else if (m.land) {
                            GROUND_CHANNEL
                        } else {
                            BOAT_CHANNEL
                        },
                    )
                }.also { if (!m.land) engine.transformManager.create(it) }
            }
        val lamps = mutableListOf<MaterialInstance>()
        val lights =
            if (m.lamps == null) {
                emptyList()
            } else {
                // Each lamp, and its reflection in the water.
                listOf(1f, 0f).map { mirrored ->
                    val light = instance("lamp")
                    light.setParameter("mirrored", mirrored)
                    light.setParameter("place", 0f, 0f, 0f, 1f)
                    light.setParameter("turned", 1f, 0f)
                    lamps += light
                    entity(m.lamps.vertices, m.lamps.indices, 0, m.lamps.count, light) {
                        culling(false)
                            .castShadows(false)
                            .receiveShadows(false)
                            .priority(6)
                            .channel(BOAT_CHANNEL)
                    }
                }
            }
        return Copy(entities.toIntArray(), lights.toIntArray(), lamps).also {
            scene.addEntities(it.entities)
            scene.addEntities(it.lights)
        }
    }

    private fun show(
        copy: Copy,
        shown: Boolean,
    ) {
        if (copy.shown == shown) return
        copy.shown = shown
        for (list in listOf(copy.entities, copy.lights)) if (shown) scene.addEntities(list) else scene.removeEntities(list)
    }

    private fun place(all: List<BayScene.Instance>) {
        val used = mutableMapOf<String, Int>()
        for (b in all) {
            val model = fleet[b.model] ?: continue
            val list = boats.getOrPut(b.model) { mutableListOf() }
            val n = used.getOrDefault(b.model, 0)
            used[b.model] = n + 1
            if (n == list.size) list += copy(model)
            show(list[n], true)
            put(list[n], b)
        }
        for ((model, list) in boats) for (n in used.getOrDefault(model, 0) until list.size) show(list[n], false)
    }

    private fun put(
        copy: Copy,
        b: BayScene.Instance,
    ) {
        val c = cos(b.turn).toFloat()
        val s = sin(b.turn).toFloat()
        val k = b.scale.toFloat() * SCALE
        val p = b.position.floats()
        val to = floatArrayOf(c * k, 0f, -s * k, 0f, 0f, k, 0f, 0f, s * k, 0f, c * k, 0f, p[0] * SCALE, p[1] * SCALE, p[2] * SCALE, 1f)
        val all = engine.transformManager
        for (e in copy.entities) all.setTransform(all.getInstance(e), to)
        for (m in copy.lamps) {
            m.setParameter("place", p[0], p[1], p[2], b.scale.toFloat())
            m.setParameter("turned", c, s)
        }
    }

    override fun attach(
        view: SurfaceView,
        changed: () -> Unit,
    ) {
        on?.let(::detach)
        on = view
        this.changed = changed
        helper =
            UiHelper(UiHelper.ContextErrorPolicy.DONT_CHECK).apply {
                renderCallback =
                    object : UiHelper.RendererCallback {
                        override fun onNativeWindowChanged(surface: Surface) {
                            drop()
                            chain = engine.createSwapChain(surface)
                            changed()
                        }

                        override fun onDetachedFromSurface() = drop()

                        override fun onResized(
                            width: Int,
                            height: Int,
                        ) {
                            this@FilamentBay.width = width
                            this@FilamentBay.height = height
                            changed()
                        }
                    }
                attachTo(view)
            }
    }

    override fun detach(view: SurfaceView) {
        if (view !== on) return
        helper?.detach()
        helper = null
        on = null
        changed = {}
        drop()
    }

    /** The surface goes as soon as this returns, so the GPU has to be done with it. */
    private fun drop() {
        val last = chain ?: return
        chain = null
        first?.let(engine::destroyFence)
        first = null
        engine.destroySwapChain(last)
        engine.flushAndWait()
    }

    override fun light(at: Instant): BayLight {
        val slot = at.epochSecond / HOLD
        lit?.let { (then, light) -> if (then == slot) return light }
        return BayLight(at, models.pack.light, picked).also { lit = slot to it }
    }

    override fun draw(
        frame: BayFrame,
        at: Instant,
        ripple: Double,
        density: Double,
    ): Boolean {
        val to = chain
        val c = frame.camera
        val unseen = min(width, height) < 1 || min(c.width, c.height) <= 1
        return to == null || unseen || draw(frame, to, at, ripple, density)
    }

    private fun draw(
        frame: BayFrame,
        to: SwapChain,
        at: Instant,
        ripple: Double,
        density: Double,
    ): Boolean {
        val c = frame.camera
        val replaced = city(BayCity.Look(c))
        for ((name, layer) in layers) show(layer, name.substringBefore(' ') !in frame.hidden && name !in replaced)
        park(c, at)
        place(frame.boats)
        val eye = Eye(c.right, c.up, c.back, c.eye, c.edges, c.near..c.far, c.shade, still = false)
        // The clouds part as the view comes closer.
        val above = 0.75 * ((6 - c.zoom) / 4).coerceIn(0.0, 1.0)
        aim(eye, width, height, light(at), at, above.toFloat(), ripple.toFloat(), density.toFloat())
        val now = System.nanoTime()
        val anyway = patience.isOver(now)
        // False while the GPU is behind, and for good if it never reports an earlier frame as done: drawing drops that frame's fence.
        val free = renderer.beginFrame(to, now)
        patience.asked(now, free, anyway)
        if (free || anyway) {
            renderer.render(view)
            renderer.endFrame()
            if (first == null) first = engine.createFence()
        }
        return free
    }

    /** Shows the city's models for a picture and asks for the ones that aren't here. Returns the parts of the land they replace. */
    private fun city(look: BayCity.Look): Set<String> {
        val blocks = models.pack.city ?: return emptySet()
        val plan = plan(blocks, look)
        models.detail?.want(plan.fetch)
        for (piece in stock(plan)) reading.launch { fetch(piece) }
        val shown = plan.show.toSet()
        for ((piece, held) in city) show(held.second, piece in shown)
        return plan.hide
    }

    /**
     * Shows the lots whose cars are large enough to see, and has their cars counted again each minute.
     *
     * Flow: docs/flows/parked-cars.md#draw-the-lots-up-close
     */
    private fun park(
        camera: BayCamera,
        at: Instant,
    ) {
        val lots = lots ?: return
        for (lot in lots.lots) {
            val near = lots.near(lot, camera)
            val here = if (near) parked.getOrPut(lot, ::Parked) else parked[lot] ?: continue
            here.drawn?.let { show(it.second, near) }
            val minute = at.epochSecond / 60
            if (!near || here.counting || here.minute == minute) continue
            here.counting = true
            here.minute = minute
            reading.launch { count(lots, lot, here, at) }
        }
    }

    private suspend fun count(
        lots: BayLots,
        lot: BayLots.Lot,
        here: Parked,
        at: Instant,
    ) {
        val doc = riders
        val shape =
            withContext(Dispatchers.Default) {
                val cars = BayLots.day(at) to lots.taken(lot, doc, at)
                if (cars == here.cars) {
                    null
                } else {
                    cars to BayShape(lots.mesh(lot, cars.second, cars.first), models.pack.glow, FloatArray(0), land = true)
                }
            }
        here.counting = false
        if (shape == null) return
        here.drawn?.let { (model, copy) -> free(model, copy) }
        here.cars = shape.first
        here.drawn = model(shape.second).let { it to copy(it) }
        changed()
    }

    private fun plan(
        city: BayCity,
        look: BayCity.Look,
    ) = city.plan(look, MOST, shelf::holds) { models.detail?.has(it) == true }

    /** Lets go of what is no longer needed. Returns what to read. */
    private fun stock(plan: BayCity.Plan): List<BayCity.Piece> {
        val (needed, old) = shelf.take(plan)
        for (piece in old) city.remove(piece)?.let { (model, copy) -> free(model, copy) }
        return needed
    }

    private suspend fun fetch(piece: BayCity.Piece) {
        val shape =
            withContext(Dispatchers.Default) {
                models.piece(piece)?.let { BayShape(it, models.pack.glow, models.pack.lights(it.name), land = true) }
            }
        if (shape != null) {
            val model = model(shape)
            // The next picture says whether it is needed still.
            city[piece] = model to copy(model).also { show(it, false) }
        }
        val file = models.pack.city?.detail(piece)
        if (shape == null && file != null) {
            models.detail?.lost(file)
            shelf.skip(piece)
        } else {
            shelf.put(piece, shape?.let { it.count / 3 })
        }
        changed()
    }

    private fun free(
        model: Model,
        copy: Copy,
    ) {
        show(copy, false)
        for (e in copy.entities + copy.lights) {
            engine.destroyEntity(e)
            EntityManager.get().destroy(e)
            things -= e
        }
        for (m in copy.lamps) {
            engine.destroyMaterialInstance(m)
            looks -= m
        }
        listOfNotNull(model.vertices, model.lamps?.vertices).forEach(engine::destroyVertexBuffer)
        listOfNotNull(model.indices, model.lamps?.indices).forEach(engine::destroyIndexBuffer)
    }

    /** Reads what a picture shows of the city: finer models follow the coarse ones, and a damaged one is left out. */
    private suspend fun prepare(look: BayCity.Look) {
        val city = models.pack.city ?: return
        while (true) {
            val needed = stock(plan(city, look))
            if (!reading.isActive || (needed.isEmpty() && !shelf.busy)) return
            needed.map { reading.launch { fetch(it) } }.joinAll()
            // The map may be reading some of the same.
            if (needed.isEmpty()) delay(20)
        }
    }

    // Filament learns that a fence has passed only as it sends more work, and a still scene draws no second frame.
    override fun shown() = first?.wait(Fence.Mode.FLUSH, 0) == Fence.FenceStatus.CONDITION_SATISFIED

    override suspend fun picture(
        shot: BayShot,
        width: Int,
        height: Int,
        at: Instant,
    ): Bitmap? {
        val aspect = width.toDouble() / height
        val look = BayCity.Look(shot, aspect, height / 3.0)
        prepare(look)
        // The map may have closed meanwhile, and the engine with it.
        if (!reading.isActive) return null
        return still(shot, look, shot.edges(aspect), width, height, at)
    }

    @Suppress("LongParameterList")
    private fun still(
        shot: BayShot,
        look: BayCity.Look,
        edges: List<Double>,
        width: Int,
        height: Int,
        at: Instant,
    ): Bitmap? =
        runCatching {
            val replaced = city(look)
            for ((name, layer) in layers) show(layer, name !in replaced)
            for (lot in parked.values) lot.drawn?.let { show(it.second, false) }
            place(listOf(shot.boat))
            val away = shot.distance
            // The shadows reach five times as far as the boat: the smaller, the sharper.
            val eye = Eye(shot.right, shot.up, shot.back, shot.eye, edges, away / 40..4.0, away * 5, still = true)
            // A still: ripples a few seconds in, at a phone's density.
            aim(eye, width, height, light(at), at, 0f, 3f, 3f)
            val paper = engine.createSwapChain(width, height, SwapChainFlags.CONFIG_READABLE)
            val pixels = ByteBuffer.allocateDirect(width * height * 4)
            // Drawn whether or not the GPU has caught up with the map.
            renderer.beginFrame(paper, System.nanoTime())
            renderer.render(view)
            renderer.readPixels(0, 0, width, height, Texture.PixelBufferDescriptor(pixels, Texture.Format.RGBA, Texture.Type.UBYTE))
            renderer.endFrame()
            engine.destroySwapChain(paper)
            engine.flushAndWait()
            Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).apply {
                copyPixelsFromBuffer(pixels)
                setHasAlpha(false)
            }
        }.getOrNull()

    /** Where the camera is, and the ways it sees along: [back] is towards the viewer. */
    @Suppress("LongParameterList")
    private class Eye(
        val right: BayPoint,
        val up: BayPoint,
        val back: BayPoint,
        val at: BayPoint,
        /** The view's left, right, bottom and top, in metres for each metre away. */
        val edges: List<Double>,
        /** The nearest and the farthest it draws. */
        val depth: ClosedFloatingPointRange<Double>,
        /** How far shadows reach. */
        val shade: Double,
        /** One picture of a boat, not the map. */
        val still: Boolean,
    )

    /** Points the camera, and hands the light to the engine and the materials. */
    @Suppress("LongParameterList")
    private fun aim(
        eye: Eye,
        width: Int,
        height: Int,
        l: BayLight,
        at: Instant,
        above: Float,
        ripple: Float,
        density: Float,
    ) {
        sky(l)
        view.viewport = Viewport(0, 0, width, height)
        stand(eye)
        sun(l, eye)
        val drift = (at.toEpochMilli() / 1000.0 * 0.00035 % 512).toFloat()
        val cloud = l.key * 0.13 + l.sky * 0.36
        for (m in listOf(land, town, boat, ring, water, behind)) {
            m.set("mistDense", l.mist)
            m.set("mistThin", l.thin)
            m.set("high", l.high)
            m.set("cloudLit", cloud)
            m.setParameter("cloudy", 0.4f)
            // The sea breeze, on the table's scale.
            m.setParameter("drift", -drift, drift * 0.4f)
            m.setParameter("lamps", l.lamps.toFloat())
            m.setParameter("above", above)
            m.set("toward", l.toward)
        }
        water.setParameter("ripple", ripple)
        for (m in listOf(land, town)) {
            m.setParameter("ripple", ripple)
            // Which picture the top of Salesforce Tower starts with.
            m.setParameter("scene", (at.toEpochMilli() / 600_000 % 5).toFloat())
        }
        // A pixel's size a metre from the camera.
        val metres = ((eye.edges[3] - eye.edges[2]) / height).toFloat()
        val from = eye.at.floats()
        for (copy in layers.values + (city.values.map { it.second } + boats.values.flatten()).filter { it.shown }) {
            for (m in copy.lamps) {
                m.set("right", eye.right)
                m.set("up", eye.up)
                m.setParameter("eye", from[0], from[1], from[2], 1f)
                m.setParameter("lamps", l.lamps.toFloat())
                m.setParameter("ripple", ripple)
                m.setParameter("metresPerPixel", metres)
                m.setParameter("least", 2.5f * density)
            }
            // By day they are off: leave them out.
            val all = engine.renderableManager
            for (e in copy.lights) all.setLayerMask(all.getInstance(e), 0xff, if (l.lamps > 0) 1 else 0)
        }
    }

    private fun stand(eye: Eye) {
        val (r, u, b) = listOf(eye.right, eye.up, eye.back).map { it.floats() }
        val p = (eye.at * SCALE.toDouble()).floats()
        camera.setModelMatrix(floatArrayOf(r[0], r[1], r[2], 0f, u[0], u[1], u[2], 0f, b[0], b[1], b[2], 0f, p[0], p[1], p[2], 1f))
        val (near, far) = eye.depth.start * SCALE to eye.depth.endInclusive * SCALE
        val e = eye.edges.map { it * near }
        camera.setProjection(Camera.Projection.PERSPECTIVE, e[0], e[1], e[2], e[3], near, far)
    }

    private fun sun(
        l: BayLight,
        eye: Eye,
    ) {
        val lights = engine.lightManager
        val at = lights.getInstance(sun)
        shadows.shadowFar = (eye.shade * SCALE).toFloat()
        // The map's shadows keep their texels in place on the ground as the camera moves.
        shadows.stable = !eye.still
        lights.setShadowOptions(at, shadows)
        val power = maxOf(l.key.x, l.key.y, l.key.z, 1e-4)
        val (x, y, z) = l.toward
        lights.setDirection(at, -x.toFloat(), -y.toFloat(), -z.toFloat())
        lights.setColor(at, (l.key.x / power).toFloat(), (l.key.y / power).toFloat(), (l.key.z / power).toFloat())
        lights.setIntensity(at, power.toFloat())
    }

    /** The sky that water and paint mirror: its colors by height, blurred more at each level. Made again only when the light changes. */
    private fun sky(l: BayLight) {
        if (l === drawn) return
        drawn = l
        for (level in 0 until SKY_LEVELS) {
            val side = SKY shr level
            val texels = direct(side * side * 6 * 12) { sky(l, side, 0.05 + 0.9 * level / (SKY_LEVELS - 1), it) }
            val pixels = Texture.PixelBufferDescriptor(texels, Texture.Format.RGB, Texture.Type.FLOAT)
            mirror.setImage(engine, level, 0, 0, 0, side, side, 6, pixels)
        }
        // A sky above and light off the ground below, as two harmonics.
        val half = (l.sky + l.ground) * (1 / (2 * Math.PI))
        val tilt = (l.sky - l.ground) * (1 / (2 * Math.PI))
        val bands = half.floats() + tilt.floats() + FloatArray(6)
        val last = ambient
        ambient =
            IndirectLight
                .Builder()
                .reflections(mirror)
                .irradiance(2, bands)
                .intensity(1f)
                .build(engine)
                .also { scene.indirectLight = it }
        last?.let(engine::destroyIndirectLight)
    }

    private fun sky(
        l: BayLight,
        side: Int,
        soft: Double,
        into: ByteBuffer,
    ) {
        for (i in 0 until side * side * 6) {
            val a = (i % side + 0.5) / side * 2 - 1
            val b = 1 - (i / side % side + 0.5) / side * 2
            val up =
                when (i / (side * side)) {
                    2 -> 1.0
                    3 -> -1.0
                    else -> b
                } / sqrt(1 + a * a + b * b)
            val low = l.mist + (l.thin - l.mist) * step(-soft, 0.0, up)
            for (f in (low + (l.high - low) * step(-soft / 2, 0.4 + soft, up)).floats()) into.putFloat(f)
        }
    }

    private fun step(
        a: Double,
        b: Double,
        v: Double,
    ) = ((v - a) / (b - a)).coerceIn(0.0, 1.0).let { it * it * (3 - 2 * it) }

    private fun MaterialInstance.set(
        name: String,
        p: BayPoint,
    ) = setParameter(name, p.x.toFloat(), p.y.toFloat(), p.z.toFloat())

    private fun BayPoint.floats() = floatArrayOf(x.toFloat(), y.toFloat(), z.toFloat())

    override fun close() {
        reading.cancel()
        models.detail?.onArrival = {}
        on?.let(::detach)
        // Frees everything made with it. The engine stops the app if a material still has an instance then, and an
        // instance can go only once nothing is drawn with it.
        things.forEach(engine::destroyEntity)
        looks.forEach(engine::destroyMaterialInstance)
        engine.destroy()
    }

    private companion object {
        /** What is drawn after what: the ring covers all of the land, and the boats and every lamp cover the ring. */
        const val GROUND_CHANNEL = 2
        const val RING_CHANNEL = 3
        const val BOAT_CHANNEL = 4

        /** The most triangles of the city in one picture, and kept on the GPU. */
        const val MOST = 1_500_000
        const val ROOM = 2_000_000

        /** Texels along a side of the wave tile. */
        const val WAVES = 256

        /** The sky that surfaces mirror: a cube's side in texels, and its levels, each blurred more. */
        const val SKY = 32
        const val SKY_LEVELS = 6

        /** The light is worked out again after this many seconds: the sun moves a tenth of a degree in 24. */
        const val HOLD = 10
    }
}
