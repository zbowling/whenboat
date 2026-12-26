// WhenBoat Android app. AGP 9 built-in Kotlin compiles the Kotlin sources;
// the Compose and serialization compiler plugins are applied explicitly.
import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import java.security.MessageDigest
import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.roborazzi)
}

// Configurable values live in android/gradle.properties (dev defaults).
fun prop(name: String): String = providers.gradleProperty(name).get()

/**
 * What Crashlytics files a build's R8 mapping under (docs/release/ship-a-build.md).
 * Its Gradle plugin would make a new one per build; this is the same for the same version.
 */
fun mappingId(
    app: String,
    versionCode: Int?,
): String = MessageDigest.getInstance("MD5").digest("$app:$versionCode".toByteArray()).joinToString("") { "%02x".format(it) }

val keystoreProperties =
    Properties().apply {
        // Release signing is read from an untracked file; keys are never committed.
        val f = rootProject.file("keystore.properties")
        if (f.isFile) f.inputStream().use(::load)
    }

// CI's store release (.github/workflows/release.yml) passes the upload key in
// the environment instead, so secret values never go through a properties
// file's escaping. When the keystore path is set, it wins over the file.
val ciSigning =
    providers.environmentVariable("ANDROID_UPLOAD_KEYSTORE_PATH").orNull?.let { path ->
        fun env(name: String) = providers.environmentVariable(name).orNull ?: error("$name is not set")
        mapOf(
            "storeFile" to path,
            "storePassword" to env("ANDROID_UPLOAD_KEYSTORE_PASSWORD"),
            "keyAlias" to env("ANDROID_UPLOAD_KEY_ALIAS"),
            "keyPassword" to env("ANDROID_UPLOAD_KEY_PASSWORD"),
        )
    }

android {
    namespace = "dev.whenboat.app"
    compileSdk = 37

    defaultConfig {
        applicationId = prop("whenboat.applicationId")
        minSdk = 29
        targetSdk = 36
        versionCode = 20
        // CI release builds may pass -Pwhenboat.versionCode=N (.github/workflows/release.yml);
        // the line above stays the checked-in number the bump commit sets.
        providers.gradleProperty("whenboat.versionCode").orNull?.let { versionCode = it.toInt() }
        versionName = "1.3.0"

        val web = prop("whenboat.webHost")
        buildConfigField("String", "PRIVACY_URL", "\"https://$web/privacy\"")
        buildConfigField("String", "TERMS_URL", "\"https://$web/terms\"")
        buildConfigField("String", "LICENSES_URL", "\"https://$web/licenses\"")
        buildConfigField("String", "SUPPORT_URL", "\"https://$web/support\"")
        buildConfigField("String", "BOARD_ORIGIN", "\"https://${prop("whenboat.boardHost")}\"")
        buildConfigField("String", "REGION", "\"sfbay\"")
        // The anonymous route counter (telemetry/), off in v1: no request, no
        // stored counts, no switch, no copy. See gradle.properties.
        buildConfigField("boolean", "TELEMETRY_AVAILABLE", prop("whenboat.telemetryAvailable").toBooleanStrict().toString())
        // Route alerts (docs/domain/route-alerts.md): the Firebase project's public client
        // values. While any is empty the build has no route alerts and no setting for them.
        buildConfigField("String", "FIREBASE_PROJECT", "\"${prop("whenboat.firebase.project")}\"")
        buildConfigField("String", "FIREBASE_SENDER", "\"${prop("whenboat.firebase.sender")}\"")
        val firebaseKey = prop("whenboat.firebase.apiKey")
        // Firebase fails in the app over a key of the wrong shape: fail here instead.
        require(firebaseKey.isEmpty() || Regex("A[A-Za-z0-9_-]{38}").matches(firebaseKey)) { "whenboat.firebase.apiKey is mistyped" }
        buildConfigField("String", "FIREBASE_KEY", "\"$firebaseKey\"")
        buildConfigField("String", "FIREBASE_APP", "\"${prop("whenboat.firebase.app")}\"")
        // Helping improve WhenBoat (sharing/): off, so no question, no section and nothing sent. See gradle.properties.
        buildConfigField("boolean", "SHARING_AVAILABLE", prop("whenboat.sharingAvailable").toBooleanStrict().toString())
        // Meta Horizon OS (Quest headsets, Meta VR Glasses): true only in the quest flavor.
        buildConfigField("boolean", "HORIZON_OS", "false")
    }

    signingConfigs {
        val signing = ciSigning ?: keystoreProperties.stringPropertyNames().associateWith(keystoreProperties::getProperty)
        if (signing.isNotEmpty()) {
            create("release") {
                storeFile = rootProject.file(signing.getValue("storeFile"))
                storePassword = signing.getValue("storePassword")
                keyAlias = signing.getValue("keyAlias")
                keyPassword = signing.getValue("keyPassword")
            }
        }
    }

    // Two products from one codebase (docs/design/woodstock.md): WhenBoat, and
    // "Woodstock by WhenBoat", the slim companion for the Oakland–Alameda Water
    // Shuttle. Same engine, fixtures, bundled timetable and API; each flavor's
    // source set (src/whenboat, src/woodstock) holds only what differs.
    flavorDimensions += "variant"
    productFlavors {
        create("whenboat") {
            dimension = "variant"
            isDefault = true
            // applicationId: defaultConfig's whenboat.applicationId (com.whenboat.app), unchanged.
            resValue("string", "com.google.firebase.crashlytics.mapping_file_id", mappingId("whenboat", defaultConfig.versionCode))
        }
        create("woodstock") {
            dimension = "variant"
            applicationId = prop("woodstock.applicationId")
            buildConfigField("String", "FIREBASE_APP", "\"${prop("woodstock.firebase.app")}\"")
            resValue("string", "com.google.firebase.crashlytics.mapping_file_id", mappingId("woodstock", defaultConfig.versionCode))
        }
        // WhenBoat for Meta Horizon OS (docs/design/horizon-os.md): the WhenBoat
        // product as a 2D panel app on Quest headsets and Meta VR Glasses. It
        // builds WhenBoat's sources (src/whenboat) plus its own manifest
        // (src/quest), which leaves out the surfaces Horizon OS has no place for.
        create("quest") {
            dimension = "variant"
            buildConfigField("boolean", "HORIZON_OS", "true")
        }
    }

    sourceSets {
        // Only Quest debug packages the immersive activity and its models.
        listOf("whenboat", "woodstock", "questRelease").forEach {
            maybeCreate(it).kotlin.srcDir("src/noBay/kotlin")
        }
        named("quest") {
            kotlin.srcDir("src/whenboat/kotlin")
        }
        // The phone side of the panel bridge (src/phone/.../panel), a single window, and the 3D Live boats models.
        named("whenboat") {
            kotlin.srcDir("src/phone/kotlin")
            assets.srcDir("src/phone/assets")
        }
        named("woodstock") {
            kotlin.srcDir("src/phone/kotlin")
            assets.srcDir("src/phone/assets")
        }
    }

    buildTypes {
        debug {
            buildConfigField("String", "API_BASE", "\"${prop("whenboat.apiBase.debug")}\"")
            buildConfigField("boolean", "DEMO_ALLOWED", "true")
        }
        release {
            buildConfigField("String", "API_BASE", "\"${prop("whenboat.apiBase.release")}\"")
            buildConfigField("boolean", "DEMO_ALLOWED", "false")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
        resValues = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests {
            isIncludeAndroidResources = true
            all {
                it.systemProperty("robolectric.pixelCopyRenderMode", "hardware")
                it.systemProperty("whenboat.fixtures", rootProject.file("../service/fixtures").absolutePath)
                it.maxHeapSize = "3g"
            }
        }
    }

    lint {
        lintConfig = rootProject.file("lint.xml")
        abortOnError = true
        checkDependencies = true
        warningsAsErrors = false
    }

    packaging {
        resources.excludes += setOf("/META-INF/versions/9/previous-compilation-data.bin")
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

roborazzi {
    // Goldens are committed next to the tests that produce them: WhenBoat's in
    // src/test/screenshots, Woodstock's in src/testWoodstock/screenshots (each
    // test names its own path).
    outputDir.set(file("src/test/screenshots"))
}

// src/test is shared, so it compiles for both flavors, but its tests and
// goldens describe WhenBoat: the Woodstock flavor runs only its own tests
// (src/testWoodstock, package dev.whenboat.app.woodstock), which reuse the
// shared helpers. WhenBoat's tasks never see src/testWoodstock.
tasks.withType<Test>().configureEach {
    if (name.contains("Woodstock")) filter { includeTestsMatching("dev.whenboat.app.woodstock.*") }
    // The quest flavor (Horizon OS) runs its own surface tests (src/testQuest) and the panel size rules.
    if (name.contains("Quest")) {
        filter {
            includeTestsMatching("dev.whenboat.app.quest.*")
            includeTestsMatching("dev.whenboat.app.PanelLayoutTest")
        }
    }
}

// The unflavored debug task names the repo's commands used before the flavors
// (`make test-android`, the README, the acceptance recipes, docs/testing.md).
// Like AGP's own assembleDebug, each runs its task for every flavor. CI and
// verify.sh name the flavored tasks.
val flavorNames = listOf("Whenboat", "Woodstock")
listOf("testDebugUnitTest", "installDebug", "recordRoborazziDebug", "verifyRoborazziDebug", "compareRoborazziDebug").forEach { alias ->
    tasks.register(alias) {
        group = "verification"
        description = "Runs ${flavorNames.joinToString(" and ") { alias.replace("Debug", "${it}Debug") }}."
        dependsOn(flavorNames.map { alias.replace("Debug", "${it}Debug") })
    }
}

// Debug-only demo timetable: the golden fixtures are copied in at build time
// (never into release builds) and turned into day files by DemoTimetable.
abstract class CopyDemoFixtures : DefaultTask() {
    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val scenario: RegularFileProperty

    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val boards: RegularFileProperty

    @get:OutputDirectory
    abstract val outputDir: DirectoryProperty

    @TaskAction
    fun copy() {
        val out = outputDir.get().asFile.resolve("demo")
        out.deleteRecursively()
        out.mkdirs()
        scenario.get().asFile.copyTo(out.resolve("evening-12-min.json"))
        boards.get().asFile.copyTo(out.resolve("boards.json"))
    }
}

val copyDemoFixtures =
    tasks.register<CopyDemoFixtures>("copyDemoFixtures") {
        val fixtures = rootProject.layout.projectDirectory.dir("../service/fixtures")
        scenario.set(fixtures.file("scenarios/evening-12-min.json"))
        boards.set(fixtures.file("boards/cases.json"))
    }

// The widget's boat: the generated brand mark (res/drawable/whenboat_mark.xml,
// from web/brand) with its colours swapped for @color/widget_boat and
// @color/widget_sea (WhenBoat: ink and blue, so RemoteViews follow light and
// dark mode; Woodstock: its always-dark yellow boat and sea). Derived at build
// time so the brand asset stays single-sourced.
abstract class ThemedWidgetMark : DefaultTask() {
    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val mark: RegularFileProperty

    @get:OutputDirectory
    abstract val outputDir: DirectoryProperty

    @TaskAction
    fun write() {
        val src = mark.get().asFile.readText()
        val colours = Regex("""android:fillColor="(#[0-9A-Fa-f]{6,8})"""").findAll(src).map { it.groupValues[1] }.toList()
        // The hull and funnel share the most common colour; everything else is the speed dash.
        val hull =
            colours
                .groupingBy { it }
                .eachCount()
                .maxByOrNull { it.value }
                ?.key ?: error("no fill colours in ${mark.get()}")
        require(colours.any { it != hull }) { "expected a second colour (the speed dash) in ${mark.get()}" }
        var themed =
            src.replace(
                Regex("""<!--.*?-->""", RegexOption.DOT_MATCHES_ALL),
                "<!-- Generated by :app:themedWidgetMark from whenboat_mark.xml. -->",
            )
        colours.distinct().forEach { c ->
            themed =
                themed.replace("\"$c\"", if (c == hull) "\"@color/widget_boat\"" else "\"@color/widget_sea\"")
        }
        val out = outputDir.get().asFile.resolve("drawable/widget_mark.xml")
        out.parentFile.mkdirs()
        out.writeText(themed)
    }
}

val themedWidgetMark =
    tasks.register<ThemedWidgetMark>("themedWidgetMark") {
        mark.set(layout.projectDirectory.file("src/main/res/drawable/whenboat_mark.xml"))
    }

androidComponents {
    onVariants(selector().withBuildType("debug")) { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(copyDemoFixtures, CopyDemoFixtures::outputDir)
    }
    onVariants { variant ->
        variant.sources.res?.addGeneratedSourceDirectory(themedWidgetMark, ThemedWidgetMark::outputDir)
    }
}

configurations.maybeCreate("questDebugImplementation")

dependencies {
    implementation(project(":core"))

    // Meta VR Layout SDK: spatial windows beside the main panel, in the Horizon OS build only.
    "questDebugImplementation"(libs.spatial.base)
    "questDebugImplementation"(libs.spatial.vr)
    "questDebugImplementation"(libs.spatial.toolkit)
    "questDebugImplementation"(libs.spatial.compose)
    "questImplementation"(platform(libs.metavrx.bom))
    "questImplementation"(libs.metavrx.layout.compose)
    "questImplementation"(libs.metavrx.layout.window.compose)

    // Draws the 3D Live boats map (src/phone/.../ui/bay), on phones only.
    "whenboatImplementation"(libs.filament)
    "woodstockImplementation"(libs.filament)

    // Google Play's in-app review card (src/phone/.../review): Horizon OS has no Play Store.
    "whenboatImplementation"(libs.play.review)
    "whenboatImplementation"(libs.play.age.signals)
    "woodstockImplementation"(libs.play.review)
    "woodstockImplementation"(libs.play.age.signals)

    // Route alerts, on phones only.
    "whenboatImplementation"(libs.firebase.messaging)
    "woodstockImplementation"(libs.firebase.messaging)

    // Crash reports a rider chose to share, on phones only.
    "whenboatImplementation"(libs.firebase.crashlytics)
    "woodstockImplementation"(libs.firebase.crashlytics)

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.process)
    implementation(libs.androidx.work.runtime)
    implementation(libs.androidx.datastore)
    implementation(libs.androidx.javascriptengine)
    implementation(libs.androidx.concurrent.futures.ktx)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.maplibre.android)

    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.foundation)
    implementation(libs.compose.material3)
    implementation(libs.compose.ui.tooling.preview)
    debugImplementation(libs.compose.ui.tooling)
    debugImplementation(libs.compose.ui.test.manifest)

    testImplementation(libs.junit)
    testImplementation(libs.kotlin.test)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.androidx.test.ext.junit)
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test.junit4)
    testImplementation(libs.roborazzi)
    testImplementation(libs.roborazzi.compose)
    testImplementation(libs.roborazzi.junit.rule)
    // The accessibility audit (Accessibility Test Framework under Robolectric): AccessibilityAuditTest.
    testImplementation(libs.compose.ui.test.junit4.accessibility)
    testImplementation(libs.roborazzi.accessibility.check)
}
