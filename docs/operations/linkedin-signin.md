# Sign in with LinkedIn (owner runbook)

LinkedIn sits next to Google, Microsoft and GitHub on the sign-in screen, which shows it only when the
provider is enabled. With WorkOS (`NEXT_PUBLIC_AUTH_PROVIDER=workos`) the API's `/auth/workos/config`
lists `linkedin` and `/auth/workos/authorize` sends `provider=LinkedInOAuth`
(`apps/api/app/domains/auth/workos_client.py`). On a member's **first** sign-in, name (`first_name`,
`last_name`) and photo (`profile_picture_url`, https only) fill the new account; existing accounts are
never overwritten. Linking still needs a verified email, as for every provider.

## 1. Create the LinkedIn app

1. LinkedIn Developers → My apps → **Create app**. App name "Remote AI Platform", the company LinkedIn
   Page (a page admin approves the association), privacy policy URL `https://remoteaiplatform.com/privacy`,
   logo; accept the terms.
2. **Products** tab → request **"Sign In with LinkedIn using OpenID Connect"** (approved instantly; scopes
   `openid`, `profile`, `email`).
3. **Auth** tab → copy the Client ID and Primary Client Secret. Paste them only into WorkOS.
4. **Authorized redirect URLs** → add the redirect URI that WorkOS shows in step 2, exactly as shown.

## 2. Configure WorkOS

WorkOS dashboard → Production environment → **Authentication → OAuth providers → LinkedIn** → Enable →
"Your app's credentials" → paste the client ID and secret → save. Copy the redirect URI it shows into the
LinkedIn app (step 1.4).

No API setting changes: the provider list is in code, and nothing goes into Infisical for this.

## 3. Check

- Sign in with LinkedIn as a new account: name and avatar are prefilled.
- Sign in with an existing account whose email matches the verified LinkedIn email: it links to that
  account (a `user_identities` row) instead of creating a second one.
