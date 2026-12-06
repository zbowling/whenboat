package dev.whenboat.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File

/** Loads the shared golden fixtures owned by service/fixtures. */
object Fixtures {
    val dir: File =
        System.getProperty("whenboat.fixtures")?.let(::File)
            ?: File(System.getProperty("user.dir"), "../../service/fixtures")

    val json = Json { ignoreUnknownKeys = true }

    fun load(rel: String): JsonObject = json.parseToJsonElement(File(dir, rel).readText()).jsonObject

    fun scenarioIds(): List<String> = load("scenarios/index.json")["scenarios"]!!.jsonArray.map { it.jsonPrimitive.content }
}

val JsonElement?.str: String? get() = if (this == null || this is JsonNull) null else jsonPrimitive.contentOrNull
