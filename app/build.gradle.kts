plugins {
    id("com.android.application")
}

// Every automated build gets a higher number, so a newer build always installs over an older one.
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
