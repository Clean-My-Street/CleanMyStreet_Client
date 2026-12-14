# CleanMyStreet

CleanMyStreet lets South Africans report illegal dumping, fund the cleanup of
verified sites, and talk to their neighbours about it. It is an Expo (SDK 57)
app for iOS, Android and web, backed by Firebase (Auth, Firestore, Storage,
Cloud Functions) with Ozow instant-EFT payments.

## Get started

```bash
npm install
npm --prefix functions install
npx expo start
```

Push notifications, Sentry and maps need a development build
(`npx expo run:android` / `npx expo run:ios` or an EAS build); Expo Go falls
back to in-app alerts. Copy `.env_example` to `.env` for optional keys.

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests for the app's pure helpers (Node 22.18+) |
| `npm run typecheck` | TypeScript check of the app |
| `npm --prefix functions test` | Unit tests for the campaign lifecycle and push sending |
| `npm --prefix functions run build` | Compiles the Cloud Functions |
| `npm run legal:build` | Builds the public privacy and terms pages |

GitHub Actions (`.github/workflows/ci.yml`) runs all of these on every pull
request.

## Firebase write API

The Firebase Cloud Function in `functions/` exposes authenticated POST endpoints.
Enable Firestore and Firebase Storage for the `cleanmystreetapp` Firebase project
and deploy the functions and database/storage rules with the Firebase CLI:

```bash
npm --prefix functions install
firebase deploy --project cleanmystreetapp --only functions,storage,firestore:rules,firestore:indexes
```

The app sends the signed-in user's Firebase ID token as a bearer token. Set
`EXPO_PUBLIC_API_URL` to the deployed function URL if the function is hosted in
a different project or region. The default is
`https://us-central1-cleanmystreetapp.cloudfunctions.net/api`.

| Endpoint | JSON body | Firestore destination |
| --- | --- | --- |
| `POST /reports` | `{ "reportId": "...", "description": "...", "wasteType": "Illegal Dumping", "latitude": -29.86, "longitude": 31.01, "imageUrl": "https://...", "imagePath": "reports/{userId}/{reportId}.jpg" }` | `reports/{reportId}` |
| `POST /community/posts` | `{ "body": "...", "category": "Cleanup" }` | `communityPosts/{postId}` |
| `POST /community/posts/{postId}/likes` | none (toggles the user's like) | `communityPosts/{postId}/likes/{userId}`, `users/{userId}/likedPosts/{postId}` |
| `POST /community/posts/{postId}/comments` | `{ "body": "..." }` | `communityPosts/{postId}/comments/{commentId}` |
| `POST /campaigns/{campaignId}/contributions` | `{ "amount": 100 }` | `campaigns/{campaignId}/contributions/{contributionId}` |
| `POST /moderation/reports` | `{ "contentType": "post" \| "comment", "postId": "...", "commentId": "...", "reason": "Spam" }` | `contentReports/{contentKey}_{userId}` |
| `POST /moderation/blocks/{userId}` | `{ "name": "..." }` (toggles the block) | `users/{userId}/blockedUsers/{blockedUserId}` |
| `POST /account/delete` | none; the user must have signed in within 5 minutes | deletes the account (see below) |
| `POST /admin/reports/{reportId}/verify` | `{ "goalAmount": 5000, "title": "..." }` (both optional) | moderators only; report → `funding`, creates `campaigns/{reportId}` |
| `POST /admin/reports/{reportId}/reject` | `{ "reason": "..." }` | moderators only; report → `rejected` |
| `POST /admin/campaigns/{campaignId}/status` | `{ "status": "funded" \| "funding" \| "scheduled" \| "completed" \| "cancelled", "note": "...", "scheduledFor": "ISO date" }` | moderators only |
| `POST /admin/payments/{paymentId}/refunded` | `{ "reference": "..." }` | moderators only; records a refund made in Ozow |
| `POST /admin/moderation/content` | `{ "contentType", "postId", "commentId", "action": "hide" \| "restore" \| "dismiss" }` | moderators only; resolves open reports |

### Report and campaign lifecycle

```
report:   pending_verification ─┬─ verify ─▶ funding ─▶ funded ─▶ scheduled ─▶ completed
                                └─ reject ─▶ rejected   (any open stage) ─▶ cancelled
```

- A new report is `pending_verification`. It shows on Sites as "Awaiting
  review" but has no campaign, so nobody can pledge to an unchecked site.
- A moderator verifies it (choosing the funding goal, R5,000 by default). That
  creates `campaigns/{reportId}` with status `funding` and moves the report
  to `funding`. Rejected reports are hidden from everyone but the reporter.
- When pledges plus payments reach the goal, the campaign and report become
  `funded` automatically and stop taking pledges. A moderator can reopen
  funding (for example after raising the goal).
- A moderator schedules the cleanup with a date once a contractor or
  volunteer group is booked, then marks it `completed`.
- Cancelling an open campaign flags every completed Ozow payment to it with
  `refundStatus: "due"`. Refund each in the Ozow merchant dashboard, then
  record it in Moderator tools › Refunds; the supporter is notified.
- The campaign and its report always share a status. The
  `onCampaignStatusChanged` trigger notifies everyone who pledged or paid, and
  the reporter, at each step.

`campaignId` is `null` in the `POST /reports` response; the app tells the
reporter their report will be checked first.

### Moderators

Give someone moderator rights by setting `Type: "admin"` on their
`users/{uid}` document in the Firebase console (users can't set it
themselves), or with the custom claim `admin: true`. Moderators see
**Moderator tools** on their Profile, with four tabs:

- **Reports**: photo, location and description of each pending report; verify
  with a goal or reject with a reason.
- **Campaigns**: mark funded, reopen, schedule with a date, mark cleaned or
  cancel, with an optional note that is sent to supporters.
- **Content**: reported posts and comments grouped by item; hide, keep
  visible or dismiss. This is where the Terms' 24-hour review promise is kept.
- **Refunds**: payments to cancelled campaigns still to be refunded.

News articles are still added in the Firebase console (see below); the
`newsArticles` rules already let moderators write them.


### Moderation

Users can report any post or comment and block any user from the ⋯ menu in
Community. Reports land in the server-only `contentReports` collection with
`status: "open"`; moderators review them in Moderator tools › Content. Content
reported by three different people gets `hidden: true` and disappears from the
app straight away until a moderator decides. The Terms of Service
promise a review within 24 hours, which App Store review requires.

### Account deletion

Profile › Privacy & Security › Delete account asks for the password again and
calls `POST /account/delete`. It deletes the user's posts (with their comments
and likes), their comments and likes elsewhere, `reportOwners` links, content
reports they filed, their profile picture and pending uploads, `users/{uid}` with
every subcollection, and finally the Auth user. Published reports and campaigns
stay, as they don't name the reporter. Payments are kept for accounting and
marked `userDeleted: true`. Deploy `firestore.indexes.json` too: deletion needs
a collection-group index on `comments.authorId`.

### Privacy policy and terms

The text lives in `src/constants/legal.ts` and is shown at `/legal?doc=privacy`
and `/legal?doc=terms`, which work signed in or out. Fill in the operator name
and contact email there before release. `npm run legal:build` then writes the
same text to `firebase-public/privacy.html` and `firebase-public/terms.html` (it refuses while
the placeholders remain), and `firebase deploy --only hosting` publishes them
at `https://cleanmystreetapp.web.app/privacy` and `/terms` for the store
listings. When the text changes materially, bump `LEGAL_VERSION`: signed-in
users whose `termsVersion` is older see a banner on Home until they accept.

Report submission requires a description, supported waste type, GPS coordinates,
and a photo URL/path; `siteName` is optional. Its campaign is created when a
moderator verifies it (see the lifecycle above). Pledges are also copied to
`users/{userId}/contributions` for the My Activity screen. The app uploads report photos to
`reports/{reporterId}/{reportId}.jpg` in Firebase Storage before creating the
Firestore document. Firestore report documents include `description`,
`wasteType`, `location` (`latitude` and `longitude`), `imageUrl`, `imagePath`,
`reporterId`, `status` (`pending_verification`), `createdAt`, and `updatedAt`.
Community categories are `Cleanup`, `Tips`, or `Question`. Contributions are
recorded as whole-ZAR pledges; this endpoint does not process payments or
store payment details (see Ozow payments below for paying now). Requests require authentication and return `400` for
invalid input, `401` when unauthenticated, and `404` when the campaign does not
exist.

The featured campaign screen submits pledges for the Firestore document
`campaigns/musgrave-road-cleanup`; create that document before using the
contribution form by running `npm --prefix functions run seed` with Admin
credentials (`gcloud auth application-default login` or
`GOOGLE_APPLICATION_CREDENTIALS`). It skips the campaign document if it already
exists.

News articles are read from the `newsArticles` collection, newest
`publishedAt` first. Each document needs `title`, `story`, `category` (`Most
Popular`, `Recent News`, `Recycling` or `Sites`) and a `publishedAt` timestamp;
`imageUrl` or `imagePath` is optional. `imageUrl` can be a direct HTTP(S) URL;
Storage paths in either field are resolved to download URLs by the app. Add or
edit articles in the Firebase console.

The News And Sites screen also searches within 25 km of the device location for
landfills, recycling centres, waste disposal sites and transfer stations. It
uses OpenStreetMap data through the public Overpass API and, when configured,
Google Places for landfill and recycling-centre listings. OpenStreetMap
contributors are credited in the facility section; tapping a result opens its
map location. Location permission is required for these searches.

OpenStreetMap search works without an API key. To enable Google Places, set
`GOOGLE_PLACES_API_KEY` in the local environment to a key with Places API (New)
enabled, then rebuild/restart the app so the Expo config is refreshed. The
existing `GOOGLE_MAPS_DEMO_KEY` can also be used as a fallback for both
Google Maps and Places, while `GOOGLE_MAPS_API_KEY` configures the native map
and is a fallback for Places. These are client-side keys; use a dedicated,
API-restricted key with billing and quota limits, and do not commit real keys.

In-app notifications live in `users/{userId}/notifications`. The API writes
them when a report is submitted, verified or rejected, when a pledge or payment
is recorded, when a refund is made, and (through `onCampaignStatusChanged`)
when a campaign changes stage. Users can only change a notification's `read`
field.

Notifications reach devices in two ways, both off until the user turns them on
in Settings and grants permission:

- **Report and campaign alerts** are push notifications. With the setting on,
  the app stores the device's Expo push token at
  `users/{userId}/pushTokens/{token}`, and the `onNotificationCreated` trigger
  sends each new notification through Expo's push service, even while the app
  is closed. Tapping one opens Notifications. Tokens Expo reports as no longer
  registered are deleted; signing out removes the device's token. Where push
  isn't available (web, simulators, Expo Go), the app falls back to showing new
  notifications locally while it is open. If you turn on "Enhanced security for
  push notifications" in Expo, set `EXPO_ACCESS_TOKEN` for the functions.
- **Cleanup reminders** schedule a local weekly notification for Saturday 08:00.

### Privacy settings

- **Show my name in Community** (`preferences.publicProfile`): when off, new
  posts and comments are stored with the name "Community member", and the
  `onProfileUpdated` trigger renames the user's existing ones. Changing your
  name in Edit Profile updates them the same way.
- **Location services** (`preferences.locationServices`, on by default): when
  off, Home and Sites never read the device location or ask for permission.
  Reporting a site still asks for GPS, since a report needs it.

### Sign-in and email

The sign-in screen has **Forgot password?**, which sends Firebase's reset
email. New accounts get a verification email; until it's confirmed, Profile
shows a banner to resend it, and the green check by the avatar only appears
for verified addresses. Changing your email in Edit Profile uses
`verifyBeforeUpdateEmail`, so the change only happens once the new address is
confirmed.

### Crash reporting and App Check

- Set `EXPO_PUBLIC_SENTRY_DSN` to send crashes and errors to Sentry
  (`src/services/errorReporting.ts`); without it nothing is sent. Reports carry
  the user ID only, no name, email or IP. For readable stack traces in release
  builds, also set `SENTRY_ORG`, `SENTRY_PROJECT` and `SENTRY_AUTH_TOKEN` in
  EAS. The root layout's `ErrorBoundary` shows a "Try again" screen instead of
  a blank app.
- App Check (`src/services/appCheck.ts`) runs on the web build when
  `EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY` is set, and the API client sends
  its token. iOS and Android need `@react-native-firebase/app-check` with the
  project's `google-services.json` and `GoogleService-Info.plist`; until then
  leave `ENFORCE_APP_CHECK` off for the functions.

### Search

Sites, News And Sites, and Community each have a search box that matches every
word typed against names, descriptions, categories and authors, ignoring case
and accents (`src/utils/search.ts`).

Direct messages in Community are hidden until
conversations have a backend. The report flow requires camera and foreground-location
permissions. Its Firebase Storage rules allow signed-in users to upload images
under their own report folder, and allow signed-in users to read report photos.
The report-location map is interactive on iOS and Android: it centers on the
device location, and users can tap the map or drag the marker to fine-tune the
dumping-site position. For Android development/production builds, set
`GOOGLE_MAPS_API_KEY` to a key with Maps SDK for Android enabled before running
`npx expo prebuild --platform android` and creating a native build, then rebuild
and reinstall the app. This prebuild step is needed when the local `android/`
directory already exists so the key is written to the Android manifest. The web
version uses Leaflet and OpenStreetMap tiles because `react-native-maps` does
not support web.

The authenticated API helpers are exported from `src/services/api.ts`. The
report workflow, including photo upload and submission, is coordinated by
`src/services/reportService.ts`; community posts and contributions use the API
helpers directly.

User settings and privacy preferences are stored in the signed-in user's
`users/{userId}.preferences` map (`activityAlerts`, `cleanupReminders`,
`locationServices`, `publicProfile`). Saved sites and campaigns are stored in
`users/{userId}/savedItems/{type}_{itemId}`. Deploy `firestore.rules` before
using those features; the rules restrict profile and saved-item access to the
owning authenticated user.

## Ozow payments

Campaigns accept real payments through [Ozow](https://ozow.com) instant EFT,
next to the existing "pledge to pay later" option. On the campaign screen the
user picks **Pay now with Ozow**, the API creates a payment and returns a
checkout link, and the user pays in their bank app. The web app does a
full-page redirect to Ozow. iOS and Android open it with
`WebBrowser.openAuthSessionAsync`. Ozow then sends the user back to
`/paymentresult`, which follows the payment live from Firestore.

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /campaigns/{campaignId}/payments` | ID token | `{ "amount": 100, "returnUrl": "cleanmystreet://paymentresult" }` creates `payments/{paymentId}` (status `pending`) and returns `checkoutUrl`. |
| `GET /payments/ozow/{paymentId}/checkout?token=…` | one-time token (30 min) | Auto-posts the SHA512-signed request to `https://pay.ozow.com`. |
| `GET/POST /payments/ozow/return` | none | Ozow's Success/Cancel/Error URL. Checks the status with Ozow's `GetTransactionByReference` API, then redirects to the payment's `returnUrl`. |
| `POST /payments/ozow/notify` | Ozow hash | Ozow's NotifyUrl. Verifies the SHA512 hash, site code and amount. |
| `POST /payments/{paymentId}/verify` | ID token | Asks Ozow for a pending payment's status again. |

A redirect alone never marks a payment as paid. A payment is settled only by a
verified notification or by Ozow's status API. Once complete, a payment is
recorded once: the API adds it to the campaign's `pledgedAmount`,
`pledgeCount` and `paidAmount`, writes `campaigns/{id}/contributions/{paymentId}`
and `users/{uid}/contributions/{paymentId}` with status `paid`, and sends an
in-app notification. If the amount doesn't match, the payment is flagged
`needsReview` and not counted. Users can read only their own `payments` documents.
