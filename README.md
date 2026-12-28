# Identity-service

## SCRUM-19 · Administrator accounts

Provisioning is an operator command. Restrict execution and database write credentials
to authorized operators. There is no public admin registration or role update endpoint.
Use the existing database migrations, including the ADMIN role and token version.

1. Set DATABASE_URL for the intended Identity database. Supply ADMIN_NAME, ADMIN_EMAIL
   and ADMIN_PASSWORD to the command through the local ignored .env or an operator
   secret store. Use a unique 15–20 character password with a digit and a special
   character. Quote values containing # in .env.
2. Run `npm run db:migrate` on a new database. Run `npm run admin:provision` from
   Identity-service, or `node dist/cli/provision-admin.js` after building.
3. The command creates an ACTIVE ADMIN with a Scrypt hash. Repeating it for an active
   administrator leaves the existing password unchanged. It refuses to promote or
   reactivate existing users. Public OTP and password recovery exclude administrators.
   Keep provisioning secrets out of the production API environment after setup.
4. To rotate an active admin password, verify DATABASE_URL and ADMIN_EMAIL, set ADMIN_PASSWORD
   and run `npm run admin:rotate-password`. Each execution updates the password hash,
   increments the token version and revokes existing sessions in one transaction.
5. Start the API with its regular database, RabbitMQ and signing settings.
   The provisioning command itself does not require RabbitMQ.

### Frontend contract

| Method | Path                 | Usage                                                                                                            |
| ------ | -------------------- | ---------------------------------------------------------------------------------------------------------------- |
| POST   | /api/v1/admin/login  | Send email and password as JSON with credentials enabled. Read data.user and data.accessToken.                   |
| GET    | /api/v1/admin/me     | Send Authorization: Bearer followed by the access token. Only a 200 response authorizes rendering the workspace. |
| POST   | /api/v1/auth/refresh | Send the HttpOnly refresh cookie. Replace the access token with data.accessToken and recheck workspace access.   |
| POST   | /api/v1/auth/logout  | Send the cookie and an empty JSON object to revoke the current session. Clear frontend auth state.               |

Use a single refresh request when restoring a session. Rotation invalidates the previous
admin access token. The protected router checks the current user, role, active status,
token version and session on every request. Missing or expired credentials return 401.
Role and status checks return 403. Already invalidated sessions return 401.
Enforce the same guard on any future admin API and gate frontend routes before rendering.

### Admin security boundaries

- Only the CLI constructs the provisioning service. Access to an operator shell and
  database write credentials is the authorization boundary. Restrict both and keep
  an audit trail of provisioning jobs.
- Admin login and public login use separate credential policies. The container shares
  one session service. A refresh token issued during public login cannot become an
  admin session after a role change. Sign in again after changing privileges.
- Browser requests to authentication routes must have an explicit trusted origin in
  CORS_ORIGIN. Originless clients can still authenticate. Cross-site requests with
  missing Origin and cross-site Fetch Metadata are rejected. Use HTTPS in production.
- New password hashes use versioned scrypt (N=32768, r=8, p=3). The verifier still
  accepts legacy salt:hash records. For a rolling deployment, first backport the
  dual-format verifier to every instance while retaining the legacy writer. Then
  deploy the v2 writer. Once v2 records exist, roll back only to the dual-reader
  build. Older readers cannot authenticate accounts with v2 hashes.
- Apply `npm run db:migrate` before deployment. Migration 0010 installs a trigger
  that increments token_version and revokes refresh sessions atomically on any
  role change or transition out of ACTIVE. Schema push alone omits the trigger.
- Replaying a rotated refresh token revokes the chain from that login. Other
  logins survive. Explicit logout everywhere still revokes all sessions.
- Admin login allows 10 failures per normalized email and 30 per client IP per
  15 minutes. Excess requests receive 429 and Retry-After. Counters are local to
  each process and reset on restart. Use shared gateway limits across replicas.
- Enforce login throttling at the API gateway and restrict direct service access.
  Require an additional factor for privileged access before production rollout.
  This service currently verifies only a password during admin login.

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

Use same-site HTTPS frontend and API origins with no paths. Register the public API origin followed by /api/v1/auth/google/callback. Keep callback queries and cookies out of proxy logs. Configure rate limiting for both Google OAuth endpoints at the API gateway. The app trusts one proxy hop, so restrict direct access and have the proxy overwrite forwarded IP headers.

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

### Postman session check

Run `tests/postman/admin.postman_collection.json` in Postman or Newman against an
isolated service. Set baseUrl to the service origin without a trailing slash and
supply adminEmail and adminPassword privately for a provisioned test account.
Enable the cookie jar. The collection logs in, accesses the workspace, refreshes,
checks access again, logs out and verifies rejection of the revoked access token.
