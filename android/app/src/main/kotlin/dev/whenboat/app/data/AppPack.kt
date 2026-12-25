package dev.whenboat.app.data

import dev.whenboat.core.engine.FeatureSettings
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import java.io.File

/**
 * The index of the words and settings that replace the ones built into the apps (docs/domain/content-packs.md;
 * service/fixtures/content/app.json). `AppPack` on Apple and service/src/lib/content/app.ts have the same rules.
 */
data class AppPack(
    override val revision: Int,
    override val files: Map<String, PackFile>,
    /** Templates by language and key, as in the engine's catalog. */
    val text: Map<String, Map<String, String>>,
    val settings: FeatureSettings,
    /** The rules' script, from the pack's file of that name; null when it has none. */
    val rules: String? = null,
) : ContentPack {
    @Serializable
    private data class Index(
        val revision: Int,
        val files: Map<String, PackFile> = emptyMap(),
        val text: Map<String, Map<String, JsonPrimitive>> = emptyMap(),
        val settings: JsonObject = JsonObject(emptyMap()),
    ) {
        val valid
            get() = revision > 0 && PackFile.valid(files) && text.values.all { t -> t.values.all { it.isString && it.content != "" } }
    }

    companion object {
        const val FORMAT = 1

        /**
         * The pack an index describes, or null when any of it is wrong. Fields it doesn't know are ignored.
         *
         * Flow: docs/flows/app-content.md#use-the-newest-app-pack
         */
        fun read(text: String): AppPack? =
            runCatching {
                val json = StoreJson.parseToJsonElement(text).jsonObject
                // The decoder would also take a number in quotes.
                val numbers = listOf("format", "revision").map { json.getValue(it) as JsonPrimitive }
                require(numbers.none { it.isString } && numbers.first().intOrNull == FORMAT)
                StoreJson.decodeFromJsonElement<Index>(json)
            }.getOrNull()
                ?.takeIf { it.valid }
                ?.let { index ->
                    val words = index.text.mapValues { (_, templates) -> templates.mapValues { it.value.content } }
                    AppPack(index.revision, index.files, words, FeatureSettings().with(index.settings))
                }
    }
}

/** The app pack on the device ([ContentStore]). */
class AppPackStore(
    /** A file of the app's assets by path: `content/app.json`, `content/rules.js`. */
    asset: (String) -> ByteArray?,
    /** The folder downloads are kept in. */
    saved: File,
) {
    private val store =
        ContentStore(
            index = INDEX,
            address = "app/${AppPack.FORMAT}.json",
            read = AppPack::read,
            bundled = { asset(if (it == INDEX) "content/$INDEX" else "content/$it.js") },
            saved = saved,
        )

    /**
     * The newer of the two copies; null when there is none.
     *
     * Flow: docs/flows/app-content.md#use-the-newest-app-pack
     */
    fun load(): AppPack? = store.load(::open)

    /**
     * Downloads the published pack when it is newer than [current], for the next start. [fetch] gives the body of
     * a 200, or null. Returns whether it did.
     *
     * Flow: docs/flows/app-content.md#check-for-a-newer-app-pack
     */
    suspend fun update(
        current: AppPack,
        fetch: suspend (String) -> ByteArray?,
    ): Boolean = store.update(current, fetch) { pack, bytes -> open(pack, bytes) != null }

    /** The pack with its script read. */
    private fun open(
        pack: AppPack,
        bytes: (PackFile) -> ByteArray?,
    ): AppPack? {
        val file = pack.files["rules"] ?: return pack
        return bytes(file)?.let { pack.copy(rules = it.decodeToString()) }
    }

    private companion object {
        const val INDEX = "app.json"
    }
}
