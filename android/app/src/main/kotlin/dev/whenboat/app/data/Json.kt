// How the app reads the service's JSON and its own files. A field it doesn't know is ignored.
// Rules: docs/api-downloads.md.
package dev.whenboat.app.data

import kotlinx.serialization.json.Json

/** Wire JSON: tolerant of fields added by newer service versions. */
val WireJson =
    Json {
        ignoreUnknownKeys = true
        explicitNulls = true
    }

/** Local storage JSON: writes defaults so schema versions are explicit on disk. */
val StoreJson =
    Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }
