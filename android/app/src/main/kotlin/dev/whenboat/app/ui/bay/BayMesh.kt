package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.StoreJson
import kotlinx.serialization.Serializable
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * One mesh of a miniature (`web/brand/bay/`): a position, a normal and a linear
 * color for each vertex, nine floats in a row, and its triangles.
 *
 * Rules: docs/design/studies/bay/README.md.
 */
internal class BayMesh(
    val name: String,
    val vertices: FloatArray,
    val indices: IntArray,
    /** What each vertex's wall or roof is, where that is known. */
    val walls: BayWalls? = null,
) {
    companion object {
        const val FLOATS_PER_VERTEX = 9
        private const val VEC3 = 3
        private const val HEADER = 20
        private const val CHUNK = 8
        private const val GLTF = 0x46546C67
        private const val JSON = 0x4E4F534A
        private const val BIN = 0x004E4942
        private const val FLOAT = 5126
        private const val SHORT = 5123
        private const val INT = 5125
        private const val BYTE = 5120
        private const val BYTE_ONE = 127f
        private const val SHORT_ONE = 65535f

        /**
         * The meshes in a binary glTF file, or null if it isn't one of ours: one
         * buffer, one primitive a mesh and no transforms, which is what
         * `docs/design/studies/bay/models.py` exports. Positions, normals and
         * colors are floats, or fractions in bytes or 16 bits.
         */
        fun read(bytes: ByteArray): List<BayMesh>? = runCatching { parse(bytes) }.getOrNull()

        private fun parse(bytes: ByteArray): List<BayMesh> {
            val file = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
            require(file.getInt(0) == GLTF && file.getInt(HEADER - Int.SIZE_BYTES) == JSON)
            val jsonEnd = HEADER + file.getInt(HEADER - CHUNK)
            val doc = StoreJson.decodeFromString(Document.serializer(), String(bytes, HEADER, jsonEnd - HEADER))
            require(file.getInt(jsonEnd + Int.SIZE_BYTES) == BIN)
            val buffer = ByteBuffer.wrap(bytes, jsonEnd + CHUNK, file.getInt(jsonEnd)).slice().order(ByteOrder.LITTLE_ENDIAN)
            return doc.meshes.map { mesh ->
                val p = mesh.primitives.single()
                val parts = listOf("POSITION", "NORMAL", "COLOR_0").map { floats(doc, p.attributes.getValue(it), buffer) }
                val count = parts[0].size / VEC3
                require(parts.all { it.size == count * VEC3 })
                val vertices = FloatArray(count * FLOATS_PER_VERTEX)
                for (i in 0 until count) {
                    parts.forEachIndexed { part, values ->
                        values.copyInto(
                            vertices,
                            i * FLOATS_PER_VERTEX + part * VEC3,
                            i * VEC3,
                            (i + 1) * VEC3,
                        )
                    }
                }
                val indices = integers(doc, p.indices, buffer)
                require(indices.all { it in 0 until count })
                BayMesh(mesh.name, vertices, indices)
            }
        }

        private fun view(
            doc: Document,
            a: Accessor,
            size: Int,
            buffer: ByteBuffer,
        ): ByteBuffer {
            val v = doc.bufferViews[a.bufferView]
            require(a.count * size <= v.byteLength)
            val part = buffer.duplicate()
            part.position(v.byteOffset)
            part.limit(v.byteOffset + a.count * size)
            return part.slice().order(ByteOrder.LITTLE_ENDIAN)
        }

        private fun floats(
            doc: Document,
            id: Int,
            buffer: ByteBuffer,
        ): FloatArray {
            val a = doc.accessors[id]
            require(a.type == "VEC3" && a.normalized == (a.componentType != FLOAT))
            val stride = doc.bufferViews[a.bufferView].byteStride

            // Each row's values, one after another.
            fun rows(
                width: Int,
                value: ByteBuffer.(Int) -> Float,
            ): FloatArray {
                val step = stride ?: (width * VEC3)
                require(step >= width * VEC3)
                val part = view(doc, a, step, buffer)
                return FloatArray(a.count * VEC3) { part.value(it / VEC3 * step + it % VEC3 * width) }
            }
            return when (a.componentType) {
                FLOAT -> rows(Float.SIZE_BYTES) { getFloat(it) }
                BYTE -> rows(Byte.SIZE_BYTES) { maxOf(get(it) / BYTE_ONE, -1f) }
                SHORT -> rows(Short.SIZE_BYTES) { getShort(it).toUShort().toInt() / SHORT_ONE }
                else -> error("unexpected vertex type")
            }
        }

        private fun integers(
            doc: Document,
            id: Int,
            buffer: ByteBuffer,
        ): IntArray {
            val a = doc.accessors[id]
            require(a.type == "SCALAR")
            return when (a.componentType) {
                SHORT -> {
                    val shorts = view(doc, a, Short.SIZE_BYTES, buffer).asShortBuffer()
                    IntArray(a.count) { shorts[it].toUShort().toInt() }
                }

                INT -> {
                    IntArray(a.count).also { view(doc, a, Int.SIZE_BYTES, buffer).asIntBuffer().get(it) }
                }

                else -> {
                    error("unexpected index type")
                }
            }
        }
    }

    @Serializable
    private class Document(
        val accessors: List<Accessor>,
        val bufferViews: List<View>,
        val meshes: List<Mesh>,
    )

    @Serializable
    private class Accessor(
        val bufferView: Int,
        val componentType: Int,
        val count: Int,
        val type: String,
        val normalized: Boolean = false,
    )

    @Serializable
    private class View(
        val byteOffset: Int = 0,
        val byteStride: Int? = null,
        val byteLength: Int,
    )

    @Serializable
    private class Mesh(
        val name: String,
        val primitives: List<Primitive>,
    )

    @Serializable
    private class Primitive(
        val attributes: Map<String, Int>,
        val indices: Int,
    )
}
