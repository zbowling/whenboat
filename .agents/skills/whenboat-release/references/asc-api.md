# App Store Connect API calls

What `scripts/asc.mjs` sends, and which calls were really made while
shipping builds 1 to 3 (2026-12-06 and 2026-12-07, from scratch scripts the
skill's script replaces). Base URL `https://api.appstoreconnect.apple.com`.
Auth: an ES256 JWT signed with the API key (`kid` = key id, `iss` = issuer
id, `aud` = `appstoreconnect-v1`, under 20 minutes), a new one per request.

| Command | Call | Made for real? |
|---|---|---|
| `app` | `GET /v1/apps?filter[bundleId]=…` | No: the scratch scripts used the numeric ids. The generalized lookup is UNVERIFIED. |
| `builds` | `GET /v1/builds?filter[app]=…&include=preReleaseVersion,buildBetaDetail` | Yes |
| `wait-build` | the same, polled every 30 s until `processingState` is `VALID` | Polling was done in a shell loop; this command is UNVERIFIED |
| `groups` | `GET /v1/apps/{id}/betaGroups` | Yes |
| `add-to-group` | `POST /v1/betaGroups/{id}/relationships/builds` | Yes, for Public beta. The internal Team group answers 422 "Cannot add internal group to a build"; it gets builds by itself. |
| `what-to-test` | `GET /v1/builds/{id}/betaBuildLocalizations`, then `PATCH` or `POST /v1/betaBuildLocalizations` (`whatsNew`) | Only the GET. Builds 1 and 2 had the note typed in the web UI. UNVERIFIED |
| `set-encryption` | `PATCH /v1/builds/{id}` (`usesNonExemptEncryption: false`) | No. Not needed: `ITSAppUsesNonExemptEncryption` is false in the apps' Info.plist. UNVERIFIED |
| `submit-beta` | `POST /v1/betaAppReviewSubmissions` | Yes, build 3 of all three products; answer `WAITING_FOR_REVIEW` |
| `versions` | `GET /v1/apps/{id}/appStoreVersions` | Yes |
| `localizations` | `GET /v1/appStoreVersions/{id}/appStoreVersionLocalizations` | Yes |
| `attach-build` | `PATCH /v1/appStoreVersions/{id}/relationships/build` | Yes, build 3 on all three versions |
| `screenshots` | `GET …/appScreenshotSets`, `POST /v1/appScreenshotSets`, `DELETE /v1/appScreenshots/{id}`, `POST /v1/appScreenshots`, the upload operations it returns, then `PATCH /v1/appScreenshots/{id}` (`uploaded`, MD5 `sourceFileChecksum`) | Yes; every set ended `COMPLETE` |
| raw `PATCH` | `/v1/appStoreVersionLocalizations/{id}` (description, keywords, promotional text), `/v1/appStoreReviewDetails/{id}` (notes), `/v1/appStoreVersions/{id}` (`releaseType: MANUAL`) | Yes |

Not done through the API: App Privacy "Publish" and submitting an App
Store version for review ("Add for Review", "Submit"). The owner does both
in App Store Connect. The API route for submission (`reviewSubmissions`)
has never been tried.

Display types used for screenshots: `APP_IPHONE_67`, `APP_IPHONE_61`,
`APP_IPAD_PRO_3GEN_129` and `APP_DESKTOP` (Mac).
