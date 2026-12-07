package dev.whenboat.app

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.core.model.Terminal
import dev.whenboat.core.model.TerminalCatalog
import org.junit.Test
import kotlin.test.assertEquals

/**
 * The pickers' order (Choose terminals, the commute editor): by display name.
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
}
