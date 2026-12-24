@file:Suppress("MagicNumber") // Vector components, buffer sizes and GL constants.

package dev.whenboat.app.ui.bay

import android.opengl.EGL14
import android.opengl.EGLExt
import android.opengl.GLES30
import android.opengl.GLSurfaceView
import java.nio.ByteBuffer
import java.nio.ByteOrder
import javax.microedition.khronos.egl.EGL10
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.egl.EGLContext
import javax.microedition.khronos.egl.EGLDisplay
import javax.microedition.khronos.egl.EGLSurface
import javax.microedition.khronos.opengles.GL10
import kotlin.math.cos
import kotlin.math.sin

/** What one frame draws, made on the main thread and handed to the GL thread whole. */
internal class BayFrame(
    val camera: BayCamera,
    val land: List<String>,
    val boats: List<BayScene.Instance>,
    /** A boat glides or the camera moves: another frame follows. */
    val moving: Boolean,
    /** The camera is on its way, which needs every frame. */
    val steering: Boolean,
) {
    companion object {
        private val LAND = listOf("bay", "blocks", "buildings", "trees")
        private val HULLS =
            listOf(
                "breeze",
                "delnorte",
                "dorado",
                "ferry",
                "gemini",
                "hydrus",
                "intintoli",
                "karl",
                "mendocino",
                "napa",
                "peralta",
                "pyxis",
                "spaulding",
                "woodstock",
            )

        /** Every model the scene draws is among [meshes]: a set without them can't be shown. */
        fun complete(meshes: List<BayMesh>) = meshes.map { it.name }.containsAll(LAND + BayScene.RING + HULLS)

        fun of(scene: BayScene) = BayFrame(scene.camera, LAND.filter(scene::showsLand), scene.instances(), scene.moving, scene.steering)
    }
}

/**
 * Draws a [BayFrame] with OpenGL ES 3. The models have one vertex format, no
 * textures and one matte material, lit as the web board's three.js view lights
 * them (web/src/lib/client/live-model.ts), so this is one shader and one draw
 * call a mesh. A lost context comes back through [onSurfaceCreated].
 */
internal class BayRenderer(
    private val meshes: List<BayMesh>,
    /** The shaders don't build on this device. Called on the GL thread. */
    private val onFailed: () -> Unit,
) : GLSurfaceView.Renderer {
    private class Loaded(
        val array: Int,
        val count: Int,
    )

    private class Program(
        val id: Int,
    ) {
        fun set(
            name: String,
            p: BayPoint,
            w: Double,
        ) = GLES30.glUniform4f(GLES30.glGetUniformLocation(id, name), p.x.toFloat(), p.y.toFloat(), p.z.toFloat(), w.toFloat())
    }

    @Volatile var frame: BayFrame? = null

    private var loaded: Map<String, Loaded> = emptyMap()
    private var backdrop: Program? = null
    private var model: Program? = null
    private var empty = 0

    override fun onSurfaceCreated(
        gl: GL10?,
        config: EGLConfig?,
    ) {
        backdrop = program(BACKDROP_VERTEX, BACKDROP_FRAGMENT)
        model = program(MODEL_VERTEX, MODEL_FRAGMENT)
        if (backdrop == null || model == null) {
            onFailed()
            return
        }
        empty = IntArray(1).also { GLES30.glGenVertexArrays(1, it, 0) }[0]
        loaded = meshes.associate { it.name to load(it) }
        GLES30.glDepthFunc(GLES30.GL_LESS)
    }

    override fun onSurfaceChanged(
        gl: GL10?,
        width: Int,
        height: Int,
    ) = GLES30.glViewport(0, 0, width, height)

    override fun onDrawFrame(gl: GL10?) {
        GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT or GLES30.GL_DEPTH_BUFFER_BIT)
        backdrop?.let(::drawWater)
        val shader = model ?: return
        frame?.let { drawFrame(shader, it) }
    }

    private fun drawWater(water: Program) {
        GLES30.glDisable(GLES30.GL_DEPTH_TEST)
        GLES30.glUseProgram(water.id)
        GLES30.glBindVertexArray(empty)
        GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3)
    }

    private fun drawFrame(
        shader: Program,
        f: BayFrame,
    ) {
        val c = f.camera
        GLES30.glEnable(GLES30.GL_DEPTH_TEST)
        GLES30.glUseProgram(shader.id)
        // Clip space is a scale of the camera's own axes, 5 m deep.
        shader.set("right", c.right, 2 * c.scale / c.width)
        shader.set("up", c.up, 2 * c.scale / c.height)
        shader.set("back", c.back, 2 * c.centerX / c.width - 1)
        shader.set("target", c.target, 1 - 2 * c.centerY / c.height)
        for (name in f.land) draw(shader, loaded[name], BayPoint(0.0, 0.0, 0.0), 1.0, 0.0)
        for (b in f.boats) draw(shader, loaded[b.model] ?: loaded["ferry"], b.position, b.scale, b.turn)
        GLES30.glBindVertexArray(0)
    }

    private fun draw(
        shader: Program,
        mesh: Loaded?,
        position: BayPoint,
        scale: Double,
        turn: Double,
    ) {
        if (mesh == null) return
        shader.set("position", position, scale)
        shader.set("turned", BayPoint(cos(turn), sin(turn), 0.0), 0.0)
        GLES30.glBindVertexArray(mesh.array)
        GLES30.glDrawElements(GLES30.GL_TRIANGLES, mesh.count, GLES30.GL_UNSIGNED_INT, 0)
    }

    private fun load(mesh: BayMesh): Loaded {
        val array = IntArray(1).also { GLES30.glGenVertexArrays(1, it, 0) }[0]
        val buffers = IntArray(2).also { GLES30.glGenBuffers(2, it, 0) }
        GLES30.glBindVertexArray(array)
        val vertices = ByteBuffer.allocateDirect(mesh.vertices.size * 4).order(ByteOrder.nativeOrder())
        vertices.asFloatBuffer().put(mesh.vertices)
        GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, buffers[0])
        GLES30.glBufferData(GLES30.GL_ARRAY_BUFFER, vertices.capacity(), vertices, GLES30.GL_STATIC_DRAW)
        val indices = ByteBuffer.allocateDirect(mesh.indices.size * 4).order(ByteOrder.nativeOrder())
        indices.asIntBuffer().put(mesh.indices)
        GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, buffers[1])
        GLES30.glBufferData(GLES30.GL_ELEMENT_ARRAY_BUFFER, indices.capacity(), indices, GLES30.GL_STATIC_DRAW)
        for (i in 0..2) {
            GLES30.glEnableVertexAttribArray(i)
            GLES30.glVertexAttribPointer(i, 3, GLES30.GL_FLOAT, false, BayMesh.FLOATS_PER_VERTEX * 4, i * 12)
        }
        GLES30.glBindVertexArray(0)
        return Loaded(array, mesh.indices.size)
    }

    private fun program(
        vertex: String,
        fragment: String,
    ): Program? {
        val id = GLES30.glCreateProgram()
        for ((type, source) in listOf(GLES30.GL_VERTEX_SHADER to vertex, GLES30.GL_FRAGMENT_SHADER to fragment)) {
            val shader = GLES30.glCreateShader(type)
            GLES30.glShaderSource(shader, source)
            GLES30.glCompileShader(shader)
            GLES30.glAttachShader(id, shader)
            GLES30.glDeleteShader(shader)
        }
        GLES30.glLinkProgram(id)
        val linked = IntArray(1).also { GLES30.glGetProgramiv(id, GLES30.GL_LINK_STATUS, it, 0) }
        return Program(id).takeIf { linked[0] == GLES30.GL_TRUE }
    }

    /** RGB with depth, four samples a pixel where the device has them. */
    class Configs : GLSurfaceView.EGLConfigChooser {
        override fun chooseConfig(
            egl: EGL10,
            display: EGLDisplay,
        ): EGLConfig = requireNotNull(best(egl, display))

        /**
         * Whether the device has one and makes a context with it. Asked before the
         * view is made: on its GL thread, either failure is a crash.
         */
        fun available(): Boolean {
            val egl = EGLContext.getEGL() as EGL10
            val display = egl.eglGetDisplay(EGL10.EGL_DEFAULT_DISPLAY)
            // The display is the process's own, so it stays initialized.
            val config = if (egl.eglInitialize(display, IntArray(2))) best(egl, display) else null
            val version = intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE)
            val context = config?.let { egl.eglCreateContext(display, it, EGL10.EGL_NO_CONTEXT, version) }
            val made = context != null && context != EGL10.EGL_NO_CONTEXT
            if (made) egl.eglDestroyContext(display, context)
            return made
        }

        private fun best(
            egl: EGL10,
            display: EGLDisplay,
        ) = find(egl, display, 24, 4) ?: find(egl, display, 24, 0) ?: find(egl, display, 16, 0)

        private fun find(
            egl: EGL10,
            display: EGLDisplay,
            depth: Int,
            samples: Int,
        ): EGLConfig? {
            val wanted =
                intArrayOf(
                    EGL10.EGL_RENDERABLE_TYPE,
                    EGLExt.EGL_OPENGL_ES3_BIT_KHR,
                    EGL10.EGL_RED_SIZE,
                    8,
                    EGL10.EGL_GREEN_SIZE,
                    8,
                    EGL10.EGL_BLUE_SIZE,
                    8,
                    EGL10.EGL_DEPTH_SIZE,
                    depth,
                    EGL10.EGL_SAMPLE_BUFFERS,
                    if (samples > 0) 1 else 0,
                    EGL10.EGL_SAMPLES,
                    samples,
                    EGL14.EGL_NONE,
                )
            val found = arrayOfNulls<EGLConfig>(1)
            val count = IntArray(1)
            return if (egl.eglChooseConfig(display, wanted, found, 1, count) && count[0] > 0) found[0] else null
        }
    }

    /**
     * Makes the view's context, on the GL thread. Without one the view throws there,
     * after this returns, so the failure is caught where the thread ends: [onFailed]
     * is told and the thread exits as it does for any view that goes away.
     */
    class Contexts(
        private val onFailed: () -> Unit,
    ) : GLSurfaceView.EGLContextFactory {
        override fun createContext(
            egl: EGL10,
            display: EGLDisplay,
            config: EGLConfig,
        ): EGLContext? {
            val version = intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE)
            val context = egl.eglCreateContext(display, config, EGL10.EGL_NO_CONTEXT, version)
            if (context != null && context != EGL10.EGL_NO_CONTEXT) return context
            Thread.currentThread().setUncaughtExceptionHandler { _, _ -> onFailed() }
            return null
        }

        override fun destroyContext(
            egl: EGL10,
            display: EGLDisplay,
            context: EGLContext,
        ) {
            egl.eglDestroyContext(display, context)
        }
    }

    /** Makes the view's surface. One that can't be made leaves the view blank, so [onFailed] is told, on the GL thread. */
    class Surfaces(
        private val onFailed: () -> Unit,
    ) : GLSurfaceView.EGLWindowSurfaceFactory {
        override fun createWindowSurface(
            egl: EGL10,
            display: EGLDisplay,
            config: EGLConfig,
            window: Any,
        ): EGLSurface? {
            val surface = runCatching { egl.eglCreateWindowSurface(display, config, window, null) }.getOrNull()
            if (surface != null && surface != EGL10.EGL_NO_SURFACE) return surface
            // A window that has just gone away is not a failure: the view asks again with its next one.
            if (egl.eglGetError() != EGL10.EGL_BAD_NATIVE_WINDOW) onFailed()
            return null
        }

        override fun destroySurface(
            egl: EGL10,
            display: EGLDisplay,
            surface: EGLSurface,
        ) {
            egl.eglDestroySurface(display, surface)
        }
    }

    private companion object {
        const val BACKDROP_VERTEX = """#version 300 es
            out vec2 at;
            void main() {
                at = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
                gl_Position = vec4(at, 0.0, 1.0);
            }
        """

        const val BACKDROP_FRAGMENT = """#version 300 es
            precision highp float;
            in vec2 at;
            out vec4 color;
            void main() {
                vec3 middle = vec3(33.0, 77.0, 101.0) / 255.0, edge = vec3(9.0, 35.0, 56.0) / 255.0;
                color = vec4(mix(middle, edge, min(length(at) / sqrt(2.0), 1.0)), 1.0);
            }
        """

        const val MODEL_VERTEX = """#version 300 es
            layout(location = 0) in vec3 vertex;
            layout(location = 1) in vec3 direction;
            layout(location = 2) in vec3 paint;
            uniform vec4 right, up, target, position, turned;
            uniform highp vec4 back;
            out vec3 normal;
            out vec3 albedo;
            vec3 turn(vec3 v) {
                return vec3(v.x * turned.x + v.z * turned.y, v.y, v.z * turned.x - v.x * turned.y);
            }
            void main() {
                vec3 p = turn(vertex * position.w) + position.xyz - target.xyz;
                gl_Position = vec4(dot(p, right.xyz) * right.w + back.w, dot(p, up.xyz) * up.w + target.w,
                    -dot(p, back.xyz) / 2.5, 1.0);
                normal = turn(direction);
                albedo = paint;
            }
        """

        // The same light as BayRenderer.swift on iPhone and iPad: a warm key from the front left, a cool
        // sky, and a matte (roughness 0.5) surface. Colors are linear until the last line.
        const val MODEL_FRAGMENT = """#version 300 es
            precision highp float;
            uniform highp vec4 back;
            in vec3 normal;
            in vec3 albedo;
            out vec4 color;
            void main() {
                const vec3 key = vec3(1.0, 0.93869, 0.76052) * 2.25;
                const vec3 sky = vec3(0.87962, 0.95597, 1.0) * 1.85, ground = vec3(0.49693, 0.65837, 0.90466) * 1.85;
                vec3 v = back.xyz, l = normalize(vec3(-3.0, 6.0, 3.0)), h = normalize(l + v), n = normalize(normal);
                // The models are two-sided.
                if (dot(n, v) < 0.0) n = -n;
                float nl = clamp(dot(n, l), 0.0, 1.0), nv = clamp(dot(n, v), 0.0, 1.0), nh = clamp(dot(n, h), 0.0, 1.0);
                const float a2 = 0.0625;
                float fresnel = 0.04 + 0.96 * pow(1.0 - clamp(dot(v, h), 0.0, 1.0), 5.0);
                float d = nh * nh * (a2 - 1.0) + 1.0;
                float shade = 0.5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 1e-6);
                vec3 light = key * nl * (1.0 - fresnel) + mix(ground, sky, 0.5 * n.y + 0.5);
                vec3 shine = key * nl * fresnel * shade * a2 / (d * d);
                vec3 c = clamp((albedo * light + shine) / 3.14159265, 0.0, 1.0);
                color = vec4(mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))), 1.0);
            }
        """
    }
}
