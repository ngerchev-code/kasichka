plugins {
    id("com.android.application")
}

// Every automated build gets a higher number, so a newer build always installs over an older one.
// Changes only when the Android part (Java, manifest, resources) changes; then a new APK is needed.
val shellVersion = rootProject.file("shell-version.txt").readText().trim().toInt()

val buildNumber = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "com.ngerchev.kasichka"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.ngerchev.kasichka"
        minSdk = 26
        targetSdk = 34
        versionCode = buildNumber
        versionName = "1.0.$buildNumber"
        buildConfigField("int", "SHELL_VERSION", shellVersion.toString())
    }

    // One fixed key for every build, so each new version installs over the previous one.
    signingConfigs {
        getByName("debug") {
            storeFile = rootProject.file("app/stable-debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { buildConfig = true }
    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}
