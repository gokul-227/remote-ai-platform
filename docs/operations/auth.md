# Sign-in providers (WorkOS AuthKit)

Members sign in with an email code or with Google, Microsoft or GitHub (LinkedIn is supported too). The
app keeps its own sign-in screen (`apps/web/src/figma/rap_auth.tsx`): brand-neutral "Continue with ..."
buttons with each provider's mark (`oauth_icons.tsx`). The API proxies the OAuth flow
(`apps/api/app/domains/auth/workos_router.py`, `workos_client.py`) and never sees a provider's client
secret: **provider credentials live only in the WorkOS dashboard**, never in our code or Infisical.

| Setting (Infisical) | Meaning |
|---|---|
| `WORKOS_OAUTH_PROVIDERS` | Comma list of the buttons to show: `google`, `microsoft`, `github`, `linkedin` (`*` = all). Unknown names are ignored. Production today: `google`. |
| `WORKOS_CLIENT_ID`, `WORKOS_API_KEY` | The WorkOS environment the app uses (already set). |

`GET /api/v1/auth/workos/config` returns the enabled list; the sign-in page shows only those buttons. Set a
provider in `WORKOS_OAUTH_PROVIDERS` only after its connection works in WorkOS, otherwise the button
leads to a WorkOS error page.

## Owner steps: enable Microsoft

1. WorkOS dashboard (production environment) > **Authentication** > **OAuth providers** > **Microsoft
   OAuth** > **Enable**. Choose "Your app's credentials" (not the WorkOS demo credentials) and copy the
   **Redirect URI** WorkOS shows.
2. Azure portal (portal.azure.com) > **Microsoft Entra ID** > **App registrations** > **New
   registration**:
   - Name: `Remote AI Platform`.
   - Supported account types: **Accounts in any organizational directory and personal Microsoft
     accounts** (multitenant + personal), so work and personal accounts can sign in.
   - Redirect URI: platform **Web**, paste the WorkOS Redirect URI from step 1. Register.
3. In the new app: **Overview** > copy the **Application (client) ID**.
4. **Certificates & secrets** > **Client secrets** > **New client secret** (description `WorkOS`, longest
   expiry offered) > copy the secret **Value** (shown once). Put a calendar reminder before it expires.
5. **API permissions**: keep Microsoft Graph `User.Read` (delegated, the default); add `openid`,
   `email`, `profile` if missing. No admin consent is needed for these.
6. Optional but recommended: **Branding & properties**: set the publisher domain / home page to
   `https://remoteaiplatform.com` so the consent screen shows a verified publisher instead of
   "unverified".
7. Back in WorkOS (step 1): paste the **Client ID** and **Client secret**, save.
8. Infisical, production: set `WORKOS_OAUTH_PROVIDERS` to `google,microsoft` (or the full list below),
   re-render the env (`ops/vm/render-env.sh`) and restart the API.
9. Test: sign in at `/login` with "Continue with Microsoft" using a personal and a work account.

## Owner steps: enable GitHub

1. WorkOS dashboard > **Authentication** > **OAuth providers** > **GitHub OAuth** > **Enable**, choose your
   own credentials and copy the **Redirect URI** (callback URL) WorkOS shows.
2. GitHub > **Settings** > **Developer settings** > **OAuth Apps** > **New OAuth App** (create it under
   the project's GitHub organisation if there is one, so it does not depend on a personal account):
   - Application name: `Remote AI Platform`.
   - Homepage URL: `https://remoteaiplatform.com`.
   - Authorization callback URL: paste the WorkOS Redirect URI from step 1.
   - Leave "Enable Device Flow" off. Register.
3. Copy the **Client ID**, then **Generate a new client secret** and copy it (shown once).
4. Optional: upload the logo so the consent screen is recognisable.
5. Back in WorkOS: paste the **Client ID** and **Client secret**, save. WorkOS asks GitHub for the
   `user:email` scope, so members with a private email still sign in with a verified address.
6. Infisical, production: `WORKOS_OAUTH_PROVIDERS=google,microsoft,github`, re-render the env and
   restart the API.
7. Test: "Continue with GitHub" at `/login`, including an account whose email is private.

## How accounts are linked

A provider sign-in is linked to an existing account by **verified email** (`user_identities`), so a member
who signed up with an email code and later uses Google, Microsoft or GitHub with the same address lands in
the same account. We never derive a public name from the email address.
