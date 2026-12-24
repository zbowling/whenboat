// The rider's age group, from the app store's answer, and what the app may
// offer them (docs/flows/age.md). Rules pinned by service/fixtures/age/cases.json.
package dev.whenboat.core.engine

enum class AgeGroup(
    val wire: String,
) {
    Child("child"),
    Teen("teen"),
    Adult("adult"),

    /** The store has no age to give. */
    Unknown("unknown"),

    /** The store hasn't answered yet. */
    Unanswered("unanswered"),
    ;

    /**
     * Whether the app may offer to share anything. Nothing is on until the rider chooses it.
     * Flow: docs/flows/age.md#decide-what-to-offer
     */
    val allowsSharing: Boolean get() = this == Adult || this == Unknown

    /**
     * Whether the app may offer route alerts.
     * Flow: docs/flows/age.md#decide-what-to-offer
     */
    val allowsAlerts: Boolean get() = this != Child
}

/** What the store said. */
sealed interface AgeAnswer {
    /** Ages inclusive. [lower] null: below the lowest age asked about; [upper] null: no top. */
    data class Range(
        val lower: Int?,
        val upper: Int?,
    ) : AgeAnswer

    /** The store has no age to give. */
    data object NotShared : AgeAnswer

    /** The store couldn't be asked. */
    data object Unavailable : AgeAnswer
}

const val TEEN_FROM = 13
const val ADULT_FROM = 18

/**
 * The youngest group [answer] allows.
 * Flow: docs/flows/age.md#work-out-the-group
 */
fun ageGroup(answer: AgeAnswer): AgeGroup =
    when (answer) {
        AgeAnswer.Unavailable -> {
            AgeGroup.Unanswered
        }

        AgeAnswer.NotShared -> {
            AgeGroup.Unknown
        }

        is AgeAnswer.Range -> {
            val youngest = answer.lower ?: 0
            when {
                answer.lower == null && answer.upper == null -> AgeGroup.Unknown
                youngest >= ADULT_FROM -> AgeGroup.Adult
                youngest >= TEEN_FROM -> AgeGroup.Teen
                else -> AgeGroup.Child
            }
        }
    }
