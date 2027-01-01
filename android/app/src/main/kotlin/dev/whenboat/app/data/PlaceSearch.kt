// Asks the service what the text in the address field could mean
// (docs/domain/address-search.md). A question holds the text and nothing about
// the rider, and nothing typed is kept: only the place they use is.
package dev.whenboat.app.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.core.engine.DirectionsPoint
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlin.math.absoluteValue
import kotlin.math.roundToInt

/** An address, a street or a place the text could mean. */
data class FoundPlace(
    val kind: Kind,
    val name: String,
    /** The city; may be empty. */
    val detail: String,
    val at: DirectionsPoint,
) {
    enum class Kind { Address, Near, Street, Place }

    /** The closest number, or a point on the street: the pin is near, not on it. */
    val rough: Boolean get() = kind == Kind.Near || kind == Kind.Street

    /**
     * What the place is called until the rider names it: as many whole words as fit.
     * The nearest number is another address, so it gives none.
     */
    fun placeName(longest: Int): String {
        val whole = SavedPlace.cut(name, longest)
        return when {
            kind == Kind.Near -> ""
            whole == name -> name
            else -> SavedPlace.cut(name, longest + 1).substringBeforeLast(" ", whole).trimEnd()
        }
    }

    override fun toString(): String = "FoundPlace(redacted)"
}

sealed interface SearchReply {
    data class Found(
        val places: List<FoundPlace>,
        val attribution: String,
    ) : SearchReply

    /** The service has no address search here. */
    data object None : SearchReply

    /** Not now. */
    data object Down : SearchReply
}

@Serializable
private data class SearchQuestion(
    val text: String,
) {
    override fun toString(): String = "SearchQuestion(redacted)"
}

@Serializable
private data class SearchAnswer(
    val results: List<Result>,
    val attribution: String = "",
) {
    @Serializable
    data class Result(
        val kind: String,
        val name: String,
        val detail: String = "",
        @SerialName("lat") val latitude: Double,
        @SerialName("lon") val longitude: Double,
    )
}

class PlaceSearch(
    private val api: WhenBoatApi,
    private val region: String,
) {
    /** False once the service said it has no address search, until the app restarts. The screens that read it follow. */
    var offered by mutableStateOf(true)
        private set

    /** Flow: docs/flows/arrive-by.md#find-an-address */
    suspend fun ask(text: String): SearchReply {
        val body = StoreJson.encodeToString(SearchQuestion.serializer(), SearchQuestion(cut(text)))
        return when (val reply = api.search("/v1/regions/$region/search", body)) {
            is TravelReply.Ok -> {
                read(reply.body)
            }

            TravelReply.Refused -> {
                offered = false
                SearchReply.None
            }

            is TravelReply.Later -> {
                SearchReply.Down
            }
        }
    }

    internal companion object {
        /** Shorter texts aren't asked about. */
        const val SHORTEST = 3
        const val LONGEST = 120

        /** The typing has to pause this long. */
        const val PAUSE_MS = 200L
        private const val MICRO = 1_000_000
        private const val MAX_LATITUDE = 90.0
        private const val MAX_LONGITUDE = 180.0

        /** The first [LONGEST] characters, as the service counts them. */
        fun cut(text: String): String =
            if (text.codePointCount(0, text.length) <= LONGEST) text else text.take(text.offsetByCodePoints(0, LONGEST))

        /** Leaves out a result it can't read. */
        fun read(body: String): SearchReply =
            try {
                val answer = StoreJson.decodeFromString(SearchAnswer.serializer(), body)
                SearchReply.Found(answer.results.mapNotNull(::found), answer.attribution)
            } catch (_: SerializationException) {
                SearchReply.Down
            }

        private fun found(r: SearchAnswer.Result): FoundPlace? {
            val kind = FoundPlace.Kind.entries.firstOrNull { it.name.lowercase() == r.kind }
            val onEarth = r.latitude.absoluteValue <= MAX_LATITUDE && r.longitude.absoluteValue <= MAX_LONGITUDE
            if (kind == null || r.name.isEmpty() || !onEarth) return null
            return FoundPlace(
                kind,
                r.name,
                r.detail,
                DirectionsPoint((r.latitude * MICRO).roundToInt(), (r.longitude * MICRO).roundToInt()),
            )
        }
    }
}
