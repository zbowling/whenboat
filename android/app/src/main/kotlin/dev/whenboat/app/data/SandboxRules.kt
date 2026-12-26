package dev.whenboat.app.data

import android.content.Context
import android.util.Log
import androidx.concurrent.futures.await
import androidx.javascriptengine.IsolateStartupParameters
import androidx.javascriptengine.JavaScriptSandbox
import dev.whenboat.core.engine.RuleScript
import dev.whenboat.core.engine.ruleCall
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import kotlin.time.Duration.Companion.seconds

/**
 * Rules that came as a script in the app pack, run in the JavaScript sandbox of the system's WebView
 * (docs/domain/content-packs.md#the-rules). The sandbox is a process of its own, open only while a rule is asked.
 * [run] stands in for it in tests.
 */
class SandboxRules(
    private val script: String,
    private val run: suspend (String) -> String?,
) : RuleScript {
    constructor(context: Context, script: String) : this(script, { context.runInSandbox(it) })

    private val lock = Mutex()
    private var failed = false
    private var last: Triple<String, JsonObject, String>? = null

    /**
     * Not asked again until the process ends once it gave none, nor while nothing but the time has changed: a trip
     * is looked at every few seconds, and the rule's answer is about its boat.
     *
     * Flow: docs/flows/app-content.md#ask-a-downloaded-rule
     */
    @Suppress("TooGenericExceptionCaught") // Whatever the sandbox throws, the built-in rule decides.
    override suspend fun answer(
        rule: String,
        facts: JsonObject,
    ): String? =
        lock.withLock {
            val asked = JsonObject(facts - "now")
            last?.takeIf { it.first == rule && it.second == asked }?.let { return it.third }
            if (failed) return null
            val answer =
                try {
                    withTimeoutOrNull(LIMIT) { run(ruleCall(script, rule, facts)) }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    Log.w("WhenBoat", "rule $rule gave no answer", e)
                    null
                }
            failed = answer == null
            last = answer?.let { Triple(rule, asked, it) }
            answer
        }

    private companion object {
        /** Starting the sandbox takes most of it. */
        val LIMIT = 5.seconds
    }
}

private const val HEAP_BYTES = 32L * 1024 * 1024

/** What [code] gives; null where the WebView has no sandbox. */
private suspend fun Context.runInSandbox(code: String): String? {
    if (!JavaScriptSandbox.isSupported()) return null
    val opening = JavaScriptSandbox.createConnectedInstanceAsync(applicationContext)
    val opened =
        try {
            opening.await()
        } catch (e: CancellationException) {
            // It may have opened just as the wait ended, and only one can be open at a time.
            opening.addListener({ runCatching { opening.get() }.getOrNull()?.close() }, Runnable::run)
            throw e
        }
    return opened.use { sandbox ->
        val limits = IsolateStartupParameters()
        if (sandbox.isFeatureSupported(JavaScriptSandbox.JS_FEATURE_ISOLATE_MAX_HEAP_SIZE)) limits.maxHeapSizeBytes = HEAP_BYTES
        sandbox.createIsolate(limits).use { it.evaluateJavaScriptAsync(code).await() }
    }
}
