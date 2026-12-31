// A link the manifest gives that isn't an address: the request fails like any other, so a sync keeps what it has.
// Rules: docs/flows/timetable-data.md.
package dev.whenboat.app

import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.HttpWhenBoatApi
import kotlinx.coroutines.test.runTest
import org.junit.Test
import kotlin.test.assertIs
import kotlin.test.assertNull

class HttpWhenBoatApiTest {
    private val api = HttpWhenBoatApi("https://api.whenboat.test", "test")

    @Test
    fun aLinkThatIsNotAnAddressIsAFailure() =
        runTest {
            for (link in listOf("http://[", "nowhere:/v1", "file:///v1/terminals", "a b")) {
                assertIs<Fetch.Failed>(api.get(link), link)
                assertNull(api.bytes(link), link)
            }
        }
}
