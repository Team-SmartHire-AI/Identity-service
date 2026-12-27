# Identity-service

## Google sign-in

Configure [Google Auth Platform](https://console.cloud.google.com/auth/overview) for your project. Complete Branding, set the [Audience](https://console.cloud.google.com/auth/audience) and add test users as appropriate. Under [Clients](https://console.cloud.google.com/auth/clients) create a Web application. Register exactly this authorized redirect URI for local development.

```text
http://localhost:3001/api/v1/auth/google/callback
```

This server flow uses OpenID, email and profile scopes. No JavaScript origin or Google secret is needed in the frontend. Use a separate HTTPS client in production.

Set the following in Identity-service/.env alongside DATABASE_URL, RABBITMQ_URL and the existing signing secrets. Keep secrets in the deployment secret store.

```dotenv
PORT=3001
IDENTITY_ORIGIN=http://localhost:3001
FRONTEND_URL=http://localhost:5173
CORS_ORIGIN=http://localhost:5173
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
```

Fill in both credentials. Leaving both empty disables the two Google endpoints (503). Run `npm ci` and `npm run db:migrate` against the intended database before deploying, even if Google is disabled. Migration 0007 adds the unique nullable Google subject to users. Start with `npm run dev`.

1. Navigate the browser to [GET /api/v1/auth/google](http://localhost:3001/api/v1/auth/google). This sets a ten-minute HttpOnly cookie and redirects to Google with state, nonce and S256 PKCE. Starting a second flow replaces the first.
2. Google returns to GET /api/v1/auth/google/callback. The backend verifies the ID token and verified email. It creates an ACTIVE CANDIDATE on first use. A random password is hashed and discarded to preserve the existing schema. The standard email password reset flow can establish a local password. Existing accounts are never linked by email alone. A changed email, conflicting account, inactive status or non-candidate role requires separate account review.
3. Success sets the normal refresh cookie and redirects to the frontend root. Failure redirects to /login?error=google_failed. The browser should POST /api/v1/auth/refresh with credentials once on return to obtain data.user and data.accessToken. POST /api/v1/auth/logout with credentials and an empty JSON object to sign out.

Use same-site HTTPS frontend and API origins with no paths. Register the public API origin followed by /api/v1/auth/google/callback. Keep callback queries and cookies out of proxy logs. The Google endpoints share a per-process limit of 30 requests per IP per minute. The app trusts one proxy hop, so restrict direct access and have the proxy overwrite forwarded IP headers. Enforce a shared limit at the gateway when running multiple replicas.

See [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) and [OWASP OAuth guidance](https://cheatsheetseries.owasp.org/cheatsheets/OAuth2_Cheat_Sheet.html).

## CI with PostgreSQL and RabbitMQ

The pinned Common workflow runs `npm test`. In GitHub Actions this starts an isolated
Docker Compose project with PostgreSQL and RabbitMQ on dynamically assigned loopback
ports. Each job generates fresh database, broker and signing credentials. CI applies
the Drizzle migrations and runs the authentication services in production mode against
these instances. It reads the OTP from the actual RabbitMQ event, verifies the account,
and checks login, refresh rotation and logout. Google account and session persistence
use the real database with a simulated Google exchange.

The unit and HTTP suites run next. Compose removes the containers and volumes on exit.
CI requires no production secrets or customer records. To reproduce this locally with
Docker Compose v2, use `GITHUB_ACTIONS=true npm test` in a clean checkout without a
local .env. Ordinary local `npm test` uses the configured environment and requires
DATABASE_URL and RABBITMQ_URL.
