package dev.whenboat.app

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.trips.nearTerminals
import dev.whenboat.app.trips.setupTerminals
import dev.whenboat.core.model.Terminal
import dev.whenboat.core.model.TerminalCatalog
import org.junit.Test
import kotlin.test.assertEquals

/**
 * The pickers' order (Choose terminals, the commute editor, the first run's
 * list, the route picker's `Near you`): by display name, except `Near you`,
 * which keeps the engine's order.
 * The catalog is sorted by id, and with Golden Gate Ferry's terminals that is
 * no longer the names' order: `sausalito` sorts before `sf-ferry-building`.
 */
class TerminalOrderTest {
    private fun terminal(
        id: String,
        name: String,
        destinations: List<String>,
    ) = Terminal(id = id, name = name, shortName = name, operator = "x", destinations = destinations)

    /** In the catalog's order, by id. */
    private val snapshot =
        TimetableSnapshot(
            catalog =
                TerminalCatalog(
                    apiVersion = 1,
                    region = "sfbay",
                    scheduleVersion = "v",
                    terminals =
                        listOf(
                            terminal("alameda-seaplane", "Alameda Seaplane Lagoon Ferry Terminal", listOf("sf-ferry-building")),
                            terminal("larkspur", "Larkspur Ferry Terminal", listOf("sf-ferry-building")),
                            terminal("oakland", "Oakland Ferry Terminal", listOf("sf-ferry-building")),
                            terminal("pier-41", "Pier 41 Ferry Terminal", emptyList()),
                            terminal("sausalito", "Sausalito Ferry Landing", listOf("sf-ferry-building")),
                            terminal(
                                "sf-ferry-building",
                                "San Francisco Ferry Building",
                                listOf("alameda-seaplane", "larkspur", "oakland", "sausalito", "gone"),
                            ),
                            terminal("zz", "angel boats", listOf("oakland")),
                        ),
                    retired = emptyList(),
                ),
        )

    @Test
    fun boardingTerminalsAreByNameAndOnlyThoseABoatLeaves() {
        // Code units, never a locale: "angel boats" after every capital.
        assertEquals(
            listOf("alameda-seaplane", "larkspur", "oakland", "sf-ferry-building", "sausalito", "zz"),
            snapshot.boardingTerminals.map { it.id },
        )
    }

    @Test
    fun destinationsAreTheListedOnesTheCatalogHoldsByName() {
        assertEquals(
            listOf("alameda-seaplane", "larkspur", "oakland", "sausalito"),
            snapshot.destinationsFrom("sf-ferry-building").map { it.id },
        )
        assertEquals(listOf("sf-ferry-building"), snapshot.destinationsFrom("larkspur").map { it.id })
        assertEquals(emptyList(), snapshot.destinationsFrom("pier-41"))
        assertEquals(emptyList(), snapshot.destinationsFrom("nowhere"))
        assertEquals(emptyList(), snapshot.destinationsFrom(null))
    }

    /**
     * The first run's `Where do you catch the boat?` (commute-model.md "The
     * fallback"): every terminal with service, by name, never in the
     * catalog's id order, and by the name the product shows.
     */
    @Test
    fun theFirstRunListIsEveryTerminalWithServiceByName() {
        assertEquals(
            listOf("alameda-seaplane", "larkspur", "oakland", "sf-ferry-building", "sausalito", "zz"),
            snapshot.setupTerminals().map { it.id },
        )
        assertEquals("San Francisco Ferry Building", snapshot.setupTerminals()[3].name)
        // The label the product shows decides the order: Woodstock's dock names, here every name in capitals.
        assertEquals(
            listOf("alameda-seaplane", "zz", "larkspur", "oakland", "sf-ferry-building", "sausalito"),
            snapshot.setupTerminals { it.name.uppercase() }.map { it.id },
        )
    }

    /**
     * The route picker's `Near you` (commute-model.md "The one-tap
     * override"): the located terminal or the candidates in the engine's
     * order, not by name; only terminals a boat leaves from, each once.
     */
    @Test
    fun nearYouKeepsTheEnginesOrder() {
        assertEquals(
            listOf("sausalito", "alameda-seaplane"),
            snapshot.nearTerminals(listOf("sausalito", "pier-41", "nowhere", "alameda-seaplane", "sausalito")).map { it.id },
        )
        assertEquals(listOf("oakland"), snapshot.nearTerminals(listOf("oakland")).map { it.id })
        assertEquals(emptyList(), snapshot.nearTerminals(emptyList()))
    }
}
