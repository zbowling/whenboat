// Root build. AGP 9 compiles Kotlin itself ("built-in Kotlin"), so :app does
// not apply org.jetbrains.kotlin.android. Declaring the Kotlin JVM plugin here
// puts KGP on the shared build classpath at the catalog version, and AGP's
// built-in Kotlin uses that same version.
plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.roborazzi) apply false
    alias(libs.plugins.spotless)
    alias(libs.plugins.detekt) apply false
}

// Formatting: ktlint (ktlint_official, see .editorconfig) through Spotless.
//   ./gradlew spotlessCheck   |   ./gradlew spotlessApply
spotless {
    kotlin {
        target("core/src/**/*.kt", "app/src/**/*.kt")
        // Generated from service/fixtures/strings (make fixtures); --check keeps it in sync.
        targetExclude("core/src/main/kotlin/dev/whenboat/core/engine/EngineCatalog.kt")
        ktlint(libs.versions.ktlint.get())
    }
    kotlinGradle {
        target("*.gradle.kts", "core/*.gradle.kts", "app/*.gradle.kts")
        ktlint(libs.versions.ktlint.get())
    }
}

// Static analysis: detekt on every module, default rules plus config/detekt.yml.
//   ./gradlew detekt
subprojects {
    apply(plugin = "io.gitlab.arturbosch.detekt")
    extensions.configure<io.gitlab.arturbosch.detekt.extensions.DetektExtension> {
        buildUponDefaultConfig = true
        parallel = true
        config.setFrom(rootProject.file("config/detekt.yml"))
        // Every source set a module has belongs in this list: detekt reads no other.
        source.setFrom(
            "src/main/kotlin",
            "src/test/kotlin",
            "src/debug/kotlin",
            "src/release/kotlin",
            // :app's product flavors (WhenBoat, Woodstock and Quest), what two of them share, and each one's own tests.
            "src/whenboat/kotlin",
            "src/woodstock/kotlin",
            "src/quest/kotlin",
            "src/questDebug/kotlin",
            "src/phone/kotlin",
            "src/noBay/kotlin",
            "src/testWhenboat/kotlin",
            "src/testWoodstock/kotlin",
            "src/testQuest/kotlin",
            "src/testQuestDebug/kotlin",
        )
    }
}

// Every project dependency graph is locked (core/ and app/ gradle.lockfile).
// Gradle plugins are pinned to exact versions in gradle/libs.versions.toml.
allprojects {
    dependencyLocking {
        lockAllConfigurations()
    }

    // Resolves every resolvable configuration of this project so that
    // `./gradlew resolveAndLockAll --write-locks` records them all.
    tasks.register("resolveAndLockAll") {
        notCompatibleWithConfigurationCache("Resolves configurations at execution time")
        doFirst {
            require(gradle.startParameter.isWriteDependencyLocks) { "Run with --write-locks" }
        }
        doLast {
            // Configurations nothing consumes (e.g. androidTest without tests) may not
            // resolve on their own; they are skipped and reported.
            project.configurations.filter { it.isCanBeResolved }.forEach { c ->
                runCatching { c.resolve() }.onFailure { logger.info("skipped ${c.name}: ${it.message?.lineSequence()?.first()}") }
            }
        }
    }
}
