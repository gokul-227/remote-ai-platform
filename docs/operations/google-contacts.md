# Google Contacts invite (owner runbook)

Feature: "Find people you know from Google" on My network (`apps/api/app/domains/network/contacts.py`).
It ships switched off behind the feature flag `contacts_import` (`FEATURE_CONTACTS_IMPORT=false`). Leave
it off in production until Google has verified the OAuth app for the contacts scopes.

## What it does (for the verification form and the privacy review)

- The member clicks the button. The API builds a Google consent URL with
  `https://www.googleapis.com/auth/contacts.other.readonly` and
  `https://www.googleapis.com/auth/contacts.readonly`, `access_type=online` (no refresh token),
  `include_granted_scopes=true`, PKCE S256 and a signed state tied to the member (10 min).
- Google returns the browser to `https://<web origin>/contacts/callback`, which posts the code to
  `POST /api/v1/contacts/google/import`. The API exchanges it server-side, reads only `emailAddresses` and
  `names` (People API `otherContacts` and `people/me/connections`, at most 5,000 each), revokes the token
  at once and holds the list only in memory.
- Matches: active, non-staff members with a public profile and no block either way. Hidden profiles,
  blocked members, staff and inactive accounts look exactly like non-members, so the response never shows
  whether an address has an account.
- Invites: only addresses the member ticks, at most 25 per rolling 24 hours, sent through Brevo with a
  "stop all invitations" link (confirm page, then the address hash goes on `invite_suppressions`).
  Suppressed addresses and existing accounts are skipped silently. `contact_invites` keeps the plaintext
  address only during the send, then only its SHA-256 hash.

## Configuration (Infisical secret names; values live only in Infisical)

| Setting | Notes |
| --- | --- |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | Google Cloud OAuth client of type Web application |
| `INVITE_SIGNING_KEY` | 32+ random bytes; signs state, contact tokens and stop links. If empty, a key is derived from the client secret, and rotating that secret invalidates old stop links. Set it before enabling. |
| `FEATURE_CONTACTS_IMPORT` | Or the staff console flag override. On only after verification. |
| `CONTACT_INVITES_PER_DAY` | Optional, default 25 |
| `CORS_ORIGINS` | Must include the callback origin |

After changing a value in Infisical, re-render the VM env (`ops/vm/render-env.sh`) and restart the API
(see [secrets and config](secrets-and-config.md)).

## Owner steps in Google Cloud

1. APIs & Services → Library → enable **Google People API**.
2. OAuth consent screen (Google Auth Platform → Branding): app name "Remote AI Platform", support email,
   logo (120×120), app domain `remoteaiplatform.com`, home page `https://remoteaiplatform.com`, privacy
   policy `https://remoteaiplatform.com/privacy` (it has the Google contacts paragraph with the Limited Use
   statement), terms `https://remoteaiplatform.com/terms`, authorized domain `remoteaiplatform.com`
   (verify ownership in Google Search Console with the same Google account).
3. Data access → add `.../auth/contacts.other.readonly` and `.../auth/contacts.readonly` (both
   **sensitive**). Dropping `contacts.readonly` leaves one fewer scope to justify; the code accepts either.
4. Clients → OAuth client ID, type **Web application**, redirect URI
   `https://remoteaiplatform.com/contacts/callback`. Put the client ID and secret into Infisical.
5. While unverified, keep publishing status **Testing** and add test users (up to 100).
6. Verification Center → "Prepare for verification":
   - Scope justification, e.g. "Members can choose to find people they already know on Remote AI Platform.
     We read only names and email addresses once, in memory, to show which contacts already have a public
     profile and to let the member pick contacts to invite. We do not store the contact list or the token
     (online access, revoked right after the read)."
   - Demo video (unlisted) showing the consent screen with app name and scopes in the URL bar, the button,
     the results (matches with Connect, the invite checklist), sending an invite, and the email with its
     stop link. Show the OAuth client ID in the URL during consent.
   - Sensitive-scope reviews take days to weeks; a CASA assessment is needed only for *restricted* scopes.
7. After approval, set publishing status **In production**, switch on `FEATURE_CONTACTS_IMPORT`, and test
   once with a non-test-user account.

## Rollback

Turn the flag off: every endpoint returns 404 and the button is hidden. Stored data is limited to
`contact_invites` (hashes) and `invite_suppressions`. Keep the suppression list even after a rollback.
