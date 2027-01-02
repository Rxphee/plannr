# AGENTS.md

This file provides guidance to AI agents (Copilot, Cursor, Claude) when working with code in this repository.

## Keeping This File Up to Date

When making changes that affect project structure, commands, architecture, ports, conventions, or configuration, update the relevant section of this file to reflect the new state. This includes:

- Adding or removing packages/services
- Changing commands or scripts
- Introducing new patterns or conventions
- Modifying ports, environment files, or Docker services
- Updating tooling or linting configuration

## Project Overview

Plannr is a lean, self-hosted issue tracker: projects, epics and issues with clear defaults instead of endless options. The repository contains two packages:

- **api/** - NestJS GraphQL backend (code-first) with MikroORM/PostgreSQL and an MCP interface
- **web/** - Next.js frontend (App Router) with Tailwind CSS and shadcn/ui

The repository is public under AGPL-3.0, so keep it exemplary clean.

## Common Commands

**Important:** Always use the correct Node version before executing any npm command or ./install.sh. Run `nvm use` in the project root to do so.

### Setup

```bash
./install.sh                     # Full installation
```

Use `./install.sh` instead of `npm install` whenever you add, remove, or update dependencies in any `package.json` file.

### Development

```bash
npm run dev                      # Start all services via dev-pm
npx dev-pm status                # Show service status
npx dev-pm logs <service>        # Tail service logs
npx dev-pm restart <service>     # Restart a service
npx dev-pm shutdown              # Stop all services
npm run browser                  # Open GraphiQL and the web app
```

dev-pm reads the `.env` files once on start. After changing a port or another variable it needs, run `npx dev-pm shutdown` and `npm run dev` again.

### Building

```bash
npm run build                    # Build all packages
npm --prefix api run build       # Build API
npm --prefix web run build       # Build Web (includes GraphQL codegen)
```

### Linting

```bash
npm run lint                     # Lint all packages
npm --prefix api run lint        # Lint API (ESLint, knip, Prettier, tsc, API can start)
npm --prefix web run lint        # Lint Web (ESLint, knip, Prettier, tsc)
```

`lint:api-can-start` runs `nest build`, which empties `api/dist`. If the dev server crashes afterwards with `Cannot find module .../dist/main`, run `npx dev-pm restart api`.

### Linting and Formatting (Auto-fix)

```bash
npm run lint:fix                     # Auto-fix all packages
npm --prefix api run lint:fix        # Auto-fix API
npm --prefix web run lint:fix        # Auto-fix Web
```

These commands auto-fix import sorting, rewrite parent imports to `@src/…`, remove unused imports, and apply Prettier formatting. The root `lint:fix` also formats config files outside the packages.

### Testing

```bash
npm --prefix api run test                          # Run all API tests (Vitest)
npm --prefix api run test -- src/path/to/file.spec.ts  # Run a specific test file
npm --prefix api run test -- -t "name"             # Run tests matching a name
npm --prefix api run test:watch                    # Watch mode
npm --prefix web run test                          # Run all Web tests (Vitest)
```

API tests are `*.spec.ts` next to the code, Web tests `*.test.ts`.

### Database

```bash
npm --prefix api run db:migrate               # Run pending migrations
npm --prefix api run db:migration:create      # Create a migration from the entity changes
npm --prefix api run fixtures                 # Drop all tables, run the migrations and fill in demo data
npm --prefix api run console -- --help        # List the console commands
npm --prefix api run console -- storage:check # Write, read and delete a test object in the S3 storage
npm --prefix api run console -- images:cleanup # Delete the images no description links to, like the nightly job
```

### Code Generation

```bash
npm --prefix web run gql:types   # Generate TypeScript types for the GraphQL documents (also runs in dev as web-codegen)
```

`api/schema.gql` is written by the API on start in development and committed; CI fails if it differs from the code.

## Architecture

### Package Structure

- `api/src/` - NestJS modules by feature: `auth/`, `users/`, `instance-roles/`, `api-tokens/`, `projects/`, `epics/`, `issues/`, `labels/`, `images/`, `project-export/`, `mcp/`, `storage/`, `healthcheck/`, `config/`, `db/`; helpers shared by several modules in `common/` (e.g. `trim` for inputs, `PaginationArgs` and `Paginated` for list queries)
- `api/src/db/` - ORM config, `migrations/`, `fixtures/` and the migration generator
- `api/src/storage/` - the optional S3 storage (`StorageService`, global) and the check behind `storage:check`
- `api/src/console.ts` - Console commands (`migrate`, `fixtures`, `images:cleanup`, `storage:check`)
- `web/src/app/` - Next.js App Router pages, Server Actions and their GraphQL documents
- `web/src/components/layout/` - parts of the app shell: `PageHeader`, `PageIntro`, `PageContent`, `ViewTabs`, `SidebarNavLink`
- `web/src/components/richText/` - the Markdown editor (`RichTextEditor`), its Tiptap extensions and `markdownToPlainText` for previews
- `web/src/components/ui/` - shadcn/ui components
- `web/src/auth/` - OIDC client and session cookies (see Authentication)
- `web/src/util/` - `gql` tag, `graphQLFetch` and `apiFetch`
- `web/src/i18n/` - next-intl request config, supported locales and date formats; the texts live in `web/messages/` (see Translations)

### Package Independence

Each package has its own `node_modules` and lockfile - this is not an npm workspace monorepo. Install dependencies per package with `npm --prefix <package> install`.

### Path Aliases

All packages use `@src/*` to map to their local `src/` directory (configured in tsconfig.json). The API is ESM (`"type": "module"`), so its relative imports end in `.js`.

### Authentication

Users log in through OpenID Connect, implemented provider-agnostic, run with Zitadel in production and in development (see Development Login). Plannr handles no passwords. The web app is the OIDC client, the API only validates the access tokens it receives.

- **Web** (`web/src/auth/`, `web/src/app/auth/`, `web/src/proxy.ts`): `/auth/login` starts the authorization code flow with PKCE (`openid-client`, a confidential client with `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`, scopes `openid profile email offline_access`), `/auth/callback` exchanges the code. The session holds the access, refresh and ID token in an encrypted `httpOnly` cookie (JWE with a key from `SESSION_SECRET`, `jose`), split into chunks (`plannr_session.0`, `.1`, …) because the tokens together can exceed the 4 KB a browser keeps per cookie. The proxy sends every request without a session to the login (back to the requested page afterwards, only paths of the app are accepted) and refreshes the access token a minute before it expires; only the proxy can, as Server Components cannot set cookies. Parallel requests share one refresh, since many providers accept a refresh token only once; this works within one process, so an instance runs one web container. After a failed refresh the session goes on until its access token expires. The proxy also sets the Content-Security-Policy (`util/contentSecurityPolicy.ts`) with a nonce per request: scripts need the nonce, which Next.js adds to its own, and images load only from the instance itself. The other security headers come from `next.config.ts`. `graphQLFetch` sends the access token as `Authorization: Bearer`. "Sign out" in the user menu (`app/sidebar/UserMenu.tsx`, a Server Action) deletes the cookies, revokes the refresh token and ends the session at the provider (RP-initiated logout back to the start page).
- **API** (`api/src/auth/`): the global `AuthGuard` tries the `AuthStrategy`s registered under `AUTH_STRATEGIES` in `AuthModule` in order, and the first that recognizes the credential logs the request in. Each returns `undefined` for a credential that is not its kind and throws `UnauthorizedException` for an invalid one of its kind, so a wrong credential never falls back to another login. The order is the personal API token (`ApiTokenAuthenticator`), then `OidcAuthStrategy`. A further login (e.g. for another client) is one more strategy in that list. `OidcAuthStrategy` takes bearer tokens shaped like a JWT and checks them with `OidcIssuer`: signature against the JWKS, issuer `OIDC_ISSUER`, audience `OIDC_AUDIENCE` and, if `OIDC_CLIENT_ID` is set, the client (`jose`). A provider that cannot be reached answers 503, not a failed login. The issuer is discovered on first use, so the API and the console start without the provider. `@Public()` marks routes without login (e.g. the healthcheck), `@CurrentUser()` injects the user into a resolver, the query `currentUser` returns it.
- **Users** are created on their first login (just in time), there is no mutation to create users. The access token carries only the subject, so the API reads email, given and family name from the userinfo endpoint, validates them (`UserInfoClaims`: `@IsEmail`, names not blank; the email is trimmed and lowercased), takes over `email_verified` as `isEmailVerified` (anything but `true` counts as unverified; stored, since API tokens log in without asking the provider) and creates the user or takes over changed values (`UsersService.syncIdentity`). It asks again for an access token every five minutes, not per request, so a user who is deactivated at the provider is logged out soon; if the provider cannot be reached, users with a valid token stay logged in. `oidcSubject` is the `sub` claim, the stable key; the email may change and is not unique.

Personal API tokens log in their user on any request, GraphQL and MCP alike, with `Authorization: Bearer plannr_…`. They are a general feature, not tied to one client. The guard runs `ApiTokenAuthenticator` (`api-tokens/`) before any other login: a request without a Plannr token is left to the other logins (a bearer token without the `plannr_` prefix too, e.g. an OIDC access token), a wrong, expired or revoked Plannr token is refused with `UNAUTHENTICATED` instead of falling back to them. The token is `plannr_<lookup ID>_<secret>`: the API stores the 16 hex characters of the lookup ID to find the row and only the SHA-256 hash of the 256-bit secret (a slow password hash would only delay every request), compared in constant time. The token itself is returned once by `createApiToken`. `expiresAt` is optional, `revokeApiToken` sets `revokedAt` (revoked tokens stay in the table but no longer appear in `apiTokens`), and `lastUsedAt` is written at most once a minute. A request logged in by a token carries it as `request.apiToken`; `RejectApiTokenGuard` uses that to keep tokens away from managing tokens, admins, deactivated users and project members, so a leaked token cannot hand out an access that outlives its revocation. A token with `isReadOnly` can only read: `AccessGuard` (`auth/access.guard.ts`) refuses mutations and every REST route that is no GET, and MCP offers it only the tools that change nothing (`/api/mcp` is a POST, so it is marked with `@ChecksReadOnlyTokens()`). Users manage their tokens on the page "API tokens" (`web/src/app/settings/api-tokens/`, linked in the user menu); the token is shown once with a copy button.

### Permissions

Instance roles come first. The **super-admin** is every user whose email is in `SUPER_ADMIN_EMAILS` (comma-separated, compared case-insensitively, each a valid address or the API does not start) and whose identity provider marks the email as verified, so nobody becomes super-admin by entering someone else's address, or whose `oidcSubject` is in `SUPER_ADMIN_SUBJECTS`. The role lives outside the database, so the super-admin cannot lock themselves out and cannot be demoted in Plannr. **Admins** (`User.isAdmin`) are appointed and removed only by the super-admin (`setUserAdmin`, refused with an API token so a leaked token cannot hand out admin rights; the super-admin's own flag cannot be changed). `InstanceRolesService` (`instance-roles/`, a global module) is the one place that decides this: every check asks `hasAdminRights`, which counts the super-admin as admin, never `user.isAdmin` directly. `User.instanceRole` (`superAdmin`, `admin`, `user`) and the query `canAppointAdmins` tell the web app; the super-admin manages the admins and deactivates users (`setUserDeactivated`) on the page "Users" (`web/src/app/users/`, under Workspace in the sidebar, only for the super-admin), and the user menu shows the role of admins and the super-admin. A deactivated user (`User.deactivatedAt`) keeps their issues and memberships, but `AccessGuard` refuses every request, with the OIDC login and with API tokens alike. The super-admin cannot be deactivated.

The services check the rights, so they hold for GraphQL and the MCP interface alike. `ProjectsService` knows them: `canManage` (owners and admins: settings, members, status, exporting and deleting the project, deleting epics and issues) and `canContribute` (owners, members and admins: creating and editing epics and issues). Viewers only read. Archived projects are read-only: `canContribute` is false for everyone, admins and the super-admin included, so every change to their epics and issues fails, including the deletions, which need `assertCanContribute` on top of `canManage`. Settings, members and status stay with `canManage`, so an owner or admin sets the project back to active to change it again. Users who are not a member see neither the project nor anything in it, admins see all projects. Admins need no membership for that, so the settings list the admins who are not a member under "Access through admin rights" (`Project.adminsWithoutMembership`, through `InstanceRolesService.usersWithAdminRights`) with a button to add them. They can still be added like anyone else and carry their instance role as a badge in the member list and as a suffix in "Add members": the membership keeps their access once their admin rights end. Both checks are also fields on `Project`, so the web app shows only the actions the user may take. An issue can be assigned to one member of its project (`Issue.assignee`), so the assignee always sees it: `ProjectsService.prepareAssignee` takes a member, makes an admin without membership a member (so the issue stays visible once their admin rights end) and refuses anyone else with `assigneeNotAMember`; removing a member unassigns their issues in the project, so the settings ask in a dialog first and name how many issues are assigned to them (`ProjectMember.assignedIssueCount`). Labels belong to the whole instance: everyone reads them, only admins create, edit and delete them. `LabelsService.canManage` decides this through `InstanceRolesService`, and the query `canManageLabels` tells the web app.

### MCP

`mcp/` serves the Model Context Protocol at `/api/mcp` with the official `@modelcontextprotocol/sdk`: Streamable HTTP, stateless (a new `McpServer` and transport per POST, GET and DELETE answer 405) and with plain JSON answers instead of an event stream. Requests are logged in like any other, so agents send a personal API token. The tools call the services directly, not GraphQL, so the services check the rights:

- `list_projects` (active and paused by default), `list_epics`, `list_issues` (in one project or, without `project`, across all active and paused projects; a fixed `view` and the filters epic, statuses, types, priorities, labels, search; open issues by default, a view needs no statuses since it shows open issues anyway; all three take `sort` and `direction`, see Sorting), `get_issue` (with epic, links and description)
- `create_epic` (name and Markdown description), `update_epic` (name or description; the other keeps its value, since `UpdateEpicInput` takes both). Deleting epics and issues and creating projects stay in the web app: an agent cancels an issue instead, and a project needs a key and members chosen on purpose.
- `create_issue` (in the epic General unless another is given, with labels and assignee), `update_issue` (title, epic, assignee, type, status, priority, due date, description, links and labels to add or remove; the labels become the whole set `UpdateIssueInput.labelIds` expects)
- `upload_image` (project key, the image as Base64 or data URL, optional alt text), only offered when the instance has a storage (`McpToolsService.canUploadImages`). It goes through `ImagesService.upload`, so rights, type and size are checked as for the web app, and answers with the Markdown line (`![Login form](/images/<id>)`) the agent puts into a description. Images reach the API as JSON, so `/api/mcp` alone takes bodies up to the largest image as Base64 (`useMcpBodyParser` in `mcp/mcp-body-parser.ts`); every other route keeps the default limit of 100 kB, since bodies are read before the login. The parser is wrapped in a function of its own name: Nest leaves out its JSON parser for all routes when it finds a middleware named `jsonParser`, and a spec keeps GraphQL working.

Tools take keys (`WEB`, `WEB-12`), epics by name or ID, labels by name (any case, `#` optional; a wrong name answers with the existing labels, so there is no tool to list them) and the assignee as `me`, an email or a full name (`null` unassigns; a wrong one answers with the members, `ProjectsService.findAssignableUsers`), and paginate with `offset` and `limit` like the API. They answer in short lines (`WEB-12 · bug · high · todo · due 2026-11-03 · Title · @Erika Mustermann · #frontend #upstream`, `get_issue` adds the email of the assignee, formatters in `mcp-format.ts`) instead of JSON, and the tool definitions stay short, because agents pay for every token. `McpToolsService` runs the class-validator rules of the GraphQL inputs on the arguments (`validateInput`), since the global `ValidationPipe` only covers resolvers, and checks every argument of `update_issue` before the first change. Errors the agent can correct (4xx exceptions) come back as tool errors with their message, others only as "The tool failed unexpectedly".

### Docker Services

- PostgreSQL 19 (port from `POSTGRESQL_PORT` in `.env`). A new major version cannot read the data of the old one, and its container exits when it finds the folder of the old version (`/var/lib/postgresql/18/docker`) in the volume. To keep the local data (Plannr and Zitadel) across a major update, dump it while the old version still runs, then start the new one on an empty volume and restore the dump. The only expected errors are the role and the database that already exist:
    ```bash
    alias dc='docker compose --env-file .env --env-file .env.local'
    dc exec -T postgres sh -c 'pg_dumpall -U "$POSTGRES_USER"' > pg-dump.sql   # still on the old version
    dc down && docker volume rm plannr_postgres
    dc up -d postgres                                                           # the new version
    dc exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d postgres -q' < pg-dump.sql
    ```
- Zitadel as the local OIDC provider (service `oidc-provider`, port from `OIDC_PROVIDER_PORT`), the same identity provider as in production, with its database `zitadel` in the `postgres` service and the login built into Zitadel instead of the Login V2 container. On its first start it creates the instance with the settings of the `ZITADEL_DEFAULTINSTANCE_*` and `ZITADEL_FIRSTINSTANCE_*` variables in `docker-compose.yml` and writes the token of the service user `setup` to `dev/zitadel/runtime/setup.pat`. Those variables only apply to a new instance.
- `dev/zitadel/setup.mts` (`npm run setup:zitadel`, run by dev-pm before each start of the web app) sets up the rest through Zitadel's API and only creates what is missing: the project with the ID `OIDC_AUDIENCE` (the audience of Zitadel's access tokens is the project ID), the app `plannr-web` with the redirect URIs of `WEB_URL` and JWT access tokens, and the development users. Zitadel generates the client ID and secret, so the script writes them to `.env.zitadel`, which only the web app reads. A lost `.env.zitadel` gets a new secret on the next run, then `npx dev-pm restart web` picks it up.
- To start the local Zitadel afresh: `docker compose --env-file .env --env-file .env.local rm -sf oidc-provider`, `docker compose --env-file .env --env-file .env.local exec postgres dropdb -U plannr zitadel`, delete `dev/zitadel/runtime/setup.pat` and `.env.zitadel`, then `npm run dev` again. The Plannr database stays.
- Garage as the local S3 storage (service `s3`, port from `S3_PORT`), configured by `dev/garage/garage.toml`. It runs as a single node (`--single-node --default-bucket`) and creates its layout and the bucket and key of `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` on start, so it needs no setup. `s3_region` in `garage.toml` has to match `S3_REGION`.

The `docker` script of dev-pm passes `.env` and `.env.local` to compose itself (`--env-file`), as dev-pm hands no `.env` files to its scripts; otherwise the ports of `.env.local` would not reach the containers.

### Development Login

The local Zitadel has three fixed users, and signing in means choosing one from a list, without a password. `dev/zitadel/setup.mts` creates them from `api/src/db/fixtures/development-users.ts` with their `oidcSubject` as user ID, and the fixtures create the matching users and memberships in Plannr:

| Login    | Name         | Role in the fixtures                                                             |
| -------- | ------------ | -------------------------------------------------------------------------------- |
| `admin`  | Ada Admin    | super-admin (`SUPER_ADMIN_EMAILS` in `.env`), member of no project, sees all     |
| `owner`  | Olivia Owner | owns most projects                                                               |
| `member` | Mia Member   | owns nothing, member of the website and the "Secret Project" Olivia does not see |

Their names say what they can do, so keep a name in line with the rights when changing the fixtures. `setup.mts` also takes changed names and email addresses over to existing users.

All three have a verified email, which the super-admin needs. The access token lives five minutes, so the refresh runs often during development. To switch users, sign out in the user menu.

The list is `dev/zitadel/login.mts` (script `login` of dev-pm, port from `OIDC_LOGIN_PORT`), a small server without dependencies that takes the place of Zitadel's login for the app `plannr-web`: `setup.mts` sets it as the app's Login V2 (`loginVersion`) and gives the service user `setup` the role `IAM_LOGIN_CLIENT`. Zitadel redirects to `/login?authRequest=…`, the page creates a session for the chosen user (`CreateSession` with only a user check) and finishes the login (`CreateCallback`). The rest of the flow, and all of `web/src/auth/`, stays the same as in production, and the Docker images do not contain the page. The users still have the password `plannr` for Zitadel's own pages. The Zitadel console (`/ui/console`) takes the login `zitadel-admin@plannr.localhost` with the password `plannr`.

### Local Ports

- API: 4000 (GraphQL at `/api/graphql`, MCP at `/api/mcp`)
- Web: 3000
- OIDC provider: 8180 (Zitadel, issuer `http://localhost:8180`)
- Development login: 8181 (`dev/zitadel/login.mts`)
- S3 storage: 3900 (Garage, bucket `plannr`)

### Code Quality

- ESLint with flat config format using `@dextinity/eslint-config` presets
- Prettier: 150 print width, 4 tab width
- Strict TypeScript enabled
- knip for unused files, exports and dependencies
- Pre-commit hooks via husky/lint-staged
- CI on GitHub Actions: lint, test and build per package; `main` only takes squash-merged pull requests with green CI

## Configuration

### TypeScript

- API targets ES2023 with `nodenext` modules
- Web targets ES2022 with `bundler` module resolution

### Environment Files

- `.env` - Development defaults (committed)
- `.env.local` - Local overrides (not committed)
- `.env.secrets` - Local secrets (not committed)
- `.env.zitadel` - Client ID and secret of the local Zitadel, written by `dev/zitadel/setup.mts` (not committed, read by the web app only)

The OIDC variables in `.env` (`OIDC_ISSUER`, `OIDC_AUDIENCE`, `SESSION_SECRET`) are development values for the local Zitadel, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` come from `.env.zitadel`, and `SUPER_ADMIN_EMAILS` names the development admin. Production sets `SUPER_ADMIN_EMAILS` to the address of its super-admin; without it the instance has no super-admin and nobody can appoint admins. Production sets its own: the API needs `OIDC_ISSUER` and `OIDC_AUDIENCE` (with Zitadel the ID of the project), the web app `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `SESSION_SECRET` (at least 32 random characters) and `WEB_URL` (the public URL, used for the redirect URIs). A changed `SESSION_SECRET` logs everyone out. With `NODE_ENV=production` the web app refuses the development value of `SESSION_SECRET` (`requireSecret` in `web/src/util/requireEnv.ts`, a test keeps it in line with `.env`): every request fails instead of running with a publicly known key. The API reads no secret of the login.

The S3 storage is optional and switched by `S3_ENDPOINT` alone: without it (also when empty, e.g. `S3_ENDPOINT=` in `.env.local`) `config.storage` is `null` and the other S3 variables are ignored; with it the API requires `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` and refuses to start without one (`StorageEnvironmentVariables`). `S3_FORCE_PATH_STYLE=true` is needed for Garage and MinIO, which expect the bucket in the path. Any S3-compatible storage works. The values in `.env` are development values for the local Garage; production sets its own and checks them with `storage:check`. Code that stores files checks `StorageService.isEnabled` first.

### Docker Images

`api/Dockerfile` and `web/Dockerfile` build the production images, both from the repository root (`docker build -f api/Dockerfile .`): the web app generates its GraphQL types from `api/schema.gql`, and locally `.npmrc` and `web/schema.gql` are symlinks out of the packages. The root `.dockerignore` lets in only `.npmrc`, `api/` and `web/`, without anything installed, built or local. The repository ships no production compose file; whoever runs Plannr brings their own.

- Both build in a stage of their own on `node` (Alpine, the version of `.nvmrc`, pinned by digest like every Docker image, see `renovate.json`) and run as the user `node`.
- The API image runs the pending migrations on every start (`node dist/console.js migrate`, then `exec node dist/main.js`, so the API gets the signals). It sets `SERVER_HOST=0.0.0.0` and `API_PORT=4000`; its healthcheck asks `/api/healthcheck/live`.
- The web image is the standalone output of Next.js (`server.js` with only the dependencies it uses, `.next/static` next to it) on port 3000. Its healthcheck asks `/healthcheck` (`app/healthcheck/route.ts`), the one page the proxy lets through without a session, as the login would ask the OIDC provider. The web app reads its configuration at runtime (no `NEXT_PUBLIC_` variables), so one image fits every instance.

`.github/workflows/images.yml` builds both images for `linux/amd64` and `linux/arm64` (each on a runner of its own architecture) on every push to `main` and every release tag and pushes them to `ghcr.io/rxphee/plannr-api` and `ghcr.io/rxphee/plannr-web`. A push to `main` tags them `main` and `sha-<commit>`, a tag `v0.2.0` tags them `sha-<commit>`, `0.2.0`, `0.2` and `latest`. Each image carries its provenance and a list of its packages (SBOM).

Workflows name actions by commit with the version as a comment, as a tag can be moved to other code; Renovate updates both. It also opens a pull request without waiting for the schedule when a direct dependency has a known vulnerability. `npm --prefix api audit --omit=dev` still lists `@graphql-tools/utils`: Apollo Server excludes the fixed versions and does not call the affected function, `mergeIncrementalResult`.

### Quick Start

`examples/quickstart/` starts Plannr from the published images (`latest`) with its own PostgreSQL and Zitadel, to try it out, not for a server. The real installation stays with whoever hosts it, so there is no production compose file.

- Web, API and `setup.mjs` share the network of the Zitadel container (`network_mode: service:oidc-provider`), so `http://localhost:8180` means Zitadel for the browser and for them alike. An issuer has to look the same to both. `web/src/auth/oidc.ts` allows `http` only for a `localhost` issuer.
- `setup.mjs` runs on every start and only creates what is missing: the project, the app and `web.env` with the client credentials and a random `SESSION_SECRET` in the volume `web-env`, which the web container reads on start. The volume `setup` with the admin token of Zitadel stays out of its reach.
- It logs in with Zitadel's own login, so there are no development users and no fixtures; the first human user of Zitadel is the super-admin.

Test changes with images built from the checkout, as `latest` does not contain them yet: a second compose file that overrides `image`, and `WEB_PORT` and `OIDC_PORT` next to a running development setup.

### Versions

The root, `api/` and `web/` share one version in their `package.json` and `package-lock.json`. Never edit it by hand: `npm run version:set -- 0.2.0` (`version.js`) sets it everywhere through `npm version`. `npm run version:check` fails when the files disagree and runs in CI (`lint:ci` of the root). A release is a pull request with the new version, then `gh release create v0.2.0 --target main --generate-notes` on the merged commit; the images workflow first runs `node version.js check` with the tag, so a tag that names another version publishes nothing. Versions follow Semantic Versioning, still `0.x`: a new feature raises the minor version, a fix the patch version.

## Key Patterns

### Post-Change Workflow

After making code changes, always run `npm --prefix <package> run lint:fix` for each affected package. This auto-fixes import ordering, removes unused imports, and applies Prettier formatting. Run this before committing or presenting changes as complete.

### API Module Structure

A feature module holds `entities/`, `dto/` (inputs), a service with the business logic and thin resolvers that only call the service. The service layer is the core that the MCP interface shares with GraphQL. Errors the user can correct are thrown as `UserError` (`common/user-error.ts`), a `BadRequestException` with a `reason` and `params`: the message stays English for MCP and the logs, `formatError` adds reason and params to the GraphQL error, and the web app shows its own text for the reason (`apiErrors` in `web/messages/`). A new reason gets a text in both message files. A field of another module's type that needs this module's service lives in a resolver of this module, so modules never depend on each other in a circle.

### Pagination

Every list (the queries `projects`, `epics`, `issues`, `labels`, `users` and `apiTokens`, the field `Project.members`) takes `offset` and `limit` (`PaginationArgs`, at most `MAX_PAGE_SIZE` = 100 per request) and returns `nodes` and `totalCount` (a `Paginated…` type built with `Paginated(Entity)`). Lists of another module are top-level queries with the parent ID (e.g. `epics(projectId)`), not fields of the parent; the members belong to the projects module and stay a field, so the project cards can load a few avatars with the count. The sort order ends with the ID, so entries with the same name keep their place across pages. Only the links and the labels of an issue and the admins of a project without membership stay plain lists, they are few by nature. `projects` filters by `statuses` and `search` (part of the name or key), `epics` by `search` (part of the name), `Project.members` and `users` by `search` (each word in the first name, last name or email). `issues` filters by epics, statuses, types, priorities and `search` (part of the title, or a number or key like `42` or `WEB-42`); without `projectId` it lists the issues of all active and paused projects the user can see, newest first by `createdAt`.

### Request Limits

The API is reachable from the internet, so one request must not keep it busy:

- **Body size**: `main.ts` turns off the body parsers of Nest. `useJsonBodyParser` takes 100 kB on every route except `/api/mcp`, where the controller reads the body itself (`readMcpBody`), after the login and with room for an image.
- **Query cost**: `queryCostPlugin` (`common/query-cost.plugin.ts`) counts every field, below a list once per entry, and refuses a query above `MAX_QUERY_COST` before it runs. A query of the web app that gets near the limit should load less instead. Output types have no field back to their parent (`Project.members` has no `project`), so queries cannot nest without end. A document has at most `MAX_QUERY_TOKENS` tokens, because parsing and validating happen before the login.
- **Requests per user**: `AuthGuard` counts each HTTP request once and answers 429 above `MAX_REQUESTS_PER_MINUTE` (`auth/request-rate-limiter.ts`). `/api/mcp` takes one message per request, no batches. Requests without a login are not counted: behind a proxy they can share one address, so the proxy limits them.
- **Relations**: MikroORM's dataloader loads the relations of a list with one query per relation.

### Sorting

`projects`, `epics` and `issues` take an optional `sort` with a `field` and a `direction` (`SortDirection`), an input built with `Sort(FieldEnum)` from `common/sort.ts`. Each module defines its fields and turns the sort into the `orderBy` of MikroORM in `<module>/<entity>-sort.ts` (`projectOrder`, `epicOrder`, `issueOrder`), so GraphQL and MCP share it. Without a sort the order stays as before (projects and epics by name, issues newest first, the view `due` the soonest due first). The order always ends with a unique tie-breaker (the ID, or the issue number within a project), so pages do not overlap. Epics keep General first in every order. Issue priority is stored as text, so it sorts by its rank (`rankOf`, low to high) instead of alphabetically; issues without a due date come last in both directions. The MCP tools `list_projects`, `list_epics` and `list_issues` take `sort` and an optional `direction`, which defaults per field to what a person expects on top (`DEFAULT_…_SORT_DIRECTIONS`: newest, highest priority, soonest due, A–Z). The web app keeps the sort in the search param `sort` (`priority-desc`, `util/sort.ts`) and leaves out the default, so the plain list keeps its URL; the `SortMenu` picks a field and a direction, `ListSort` wires it to the URL for the lists of projects and epics, and the issue list keeps it in `IssueListParams`, where it survives a change of view or a reset of the filters.

### Issue Views

The fixed views of the issue list are the `IssueView` argument of `issues` (`issues/issue-views.ts`), so GraphQL and the MCP interface share them: `focus` (priority high), `due` (with a due date, sorted by it), `bugs` (type bug), `pullRequests` (a link detected as a GitHub pull request) and `assignedToMe` (assigned to the current user, so a view condition gets the user). Each view shows open issues only (todo or in progress) and is combined with the filter (AND). A new view gets its condition there and a tab in `web/…/issues/issueViews.ts`, which the issue list and the page of an epic share.

### Entities

An entity is a MikroORM entity and a GraphQL object type in one class, with the legacy decorators from `@mikro-orm/decorators/legacy`. IDs are UUID v4 from `randomUUID()` (`node:crypto`). Every entity has `createdAt` and `updatedAt` (`onUpdate`), except records that never change (`IssueLink`, `ApiToken`, whose use and revocation have their own times). Relations are `Ref<…>` and exposed in GraphQL through a `@ResolveField` that loads them. Values computed from other tables are `@Formula` properties instead of stored columns (e.g. the issue counts of an epic). Dates without time are `date` columns, strings like `2026-10-29` and the `LocalDate` scalar from graphql-scalars in GraphQL.

### Validation

class-validator runs automatically only on resolver arguments (global `ValidationPipe`). Inputs and entities carry the same domain rules, shared through constants such as `projects/project-constraints.ts`. Only rules that matter: no validators for values the code sets itself (IDs, timestamps), `@IsNotEmpty()` only where other validators would let `""` pass (not next to `@IsEmail()` or a `@Matches` that needs characters), and no length limits on text that comes from elsewhere, e.g. the names from the identity provider. Descriptions, searches and lists of IDs share the limits in `common/input-limits.ts`, also in the schemas of the MCP tools. Text inputs are trimmed with `@Transform` before they are validated. Update inputs mark a field that stays as it is when left out with `@IsOmittable()`, which refuses `null`, and use `@IsOptional()` only where `null` removes the value, e.g. the due date. Each rule has a spec.

### Migrations

Migrations are generated with `db:migration:create`, which compares the entities with the current database. They only have `up()`: the custom `MigrationGenerator` (`api/src/db/migration-generator.ts`) leaves out `down()`, a broken migration is fixed with a new one. It also formats the file with Prettier, and `lint:prettier` checks the migrations, since ESLint ignores them. Never change the generated `name` of a migration, MikroORM tracks executed migrations by it. To regenerate a migration that is not merged yet: delete it, run `fixtures` (with no migrations it leaves the database empty), then run `db:migration:create` and `fixtures` again.

Entities and migrations are found relative to `api/src/db/ormconfig.ts`: the console and the MikroORM CLI run from `src/` (TypeScript through `@swc-node/register`), production runs from `dist/`.

### Fixtures

Each entity has its own fixture service in `api/src/db/fixtures/` (`users-fixture.service.ts` with the users of the development login, `projects-fixture.service.ts`, `epics-fixture.service.ts`, `issues-fixture.service.ts`, `api-tokens-fixture.service.ts`). Ada is also an admin (`isAdmin`), so she keeps the admin rights without `SUPER_ADMIN_EMAILS`, and the first team member (Lukas Berger) is an admin, so the page "Users" shows both roles. The API tokens of Max (the development user) cover an unused, an expired and a revoked one; their secrets are lost like after any creation, so a token to try out is created on the page "API tokens". The website project gets more than one page of issues. `FixturesService` drops the tables, runs the migrations and calls them in order. Fixtures create data through the regular services where possible and never run in production.

### Web Structure

Pages are Server Components that load data with `graphQLFetch` (server only). Mutations are Server Actions (`actions.ts`) that take the input as an object and return `{ error?: string }`. A Client Component that reads data while the user types (the search of the command menu) calls a Server Function in its own file (e.g. `commandMenu/searchCommandMenu.ts`), so every request runs through `graphQLFetch` on the server; it debounces and keeps only the answer to the latest request. GraphQL documents live in `*.gql.ts` next to their use; codegen writes the types to `*.gql.generated.ts` with the prefix `GQL`. Next.js 16 differs from older versions: read `web/AGENTS.md` and the docs in `web/node_modules/next/dist/docs/` before writing Next.js code.

Toasts are shadcn `Sonner` (`components/ui/Sonner.tsx`, without next-themes, as its colors are the theme tokens) with the `Toaster` in the root layout. A Client Component calls `toast.success` from `sonner` after an action whose result the current page does not show: a new issue or epic (with "Open", as it may land on another page, view or epic; `useIssueCreatedToast` for issues), a new label or new members in a paginated list, saved project settings, and deleted projects, epics and issues. Changes that show in place (a property, a role, a removed row) get no toast, and errors stay next to their form or control instead of a toast. A delete action skips the refresh (`skipRefresh` in `util/runMutation.ts`) and its dialog navigates with `router.push` after the toast: after a `redirect` in the action the caller never continues, and a refresh would render the page of what was just deleted.

### App Shell

The root layout puts the sidebar (`app/sidebar/`, shadcn variant `inset`) next to every page, so the page sits on its own rounded surface, clearly apart from the navigation. On phones the sidebar is a sheet over the page, which closes when the path changes (`CloseMobileSidebarOnNavigation` in the root layout), so a tap on a link shows the new page. The sidebar works in the context of one project: at the top the `ProjectSwitcher` shows the open project and switches to another (active and paused ones with a search by name or key, then "All projects"; a shadcn `Combobox`, so typing and Enter open the first match), below it `ProjectNavigation` lists the sections of that project (overview, epics, issues, settings; epics come first because they split the project before issues fill it), then the workspace links, the theme switcher and the user menu (name and email of the logged-in user, "API tokens" and "Sign out"). Both find the open project by the key in the path (`useCurrentProject`); outside a project the switcher shows "Choose a project" and the project sections disappear. A page starts with a `PageHeader` (sidebar toggle and breadcrumbs; on phones only the current page and the one above it), followed by a `PageIntro` (title, optional icon, badge, meta line, description and the main actions such as "New project", with the view tabs on its bottom border; a long title is truncated, and on phones the actions move below the title, so the page never scrolls sideways) and the content in a `PageContent`. `PageIntro` and `PageContent` share a centered maximum width, so on wide screens the content does not stretch and title and content line up; forms like the settings get an even smaller width inside. Views of a list (e.g. open and archived projects) are `ViewTabs` that link to search params, so a view can be bookmarked. The sections of a project live in the sidebar, not in tabs; each section page renders its own `PageHeader` and `PageIntro`. `ViewTabs` stay for views within one page, e.g. the fixed views of the issue list. The command menu (`app/commandMenu/`, shadcn `Command`) wraps the app in the root layout: ⌘K or Ctrl+K opens it on every page (also from the "Search" entry in the sidebar) to find issues and projects, and C outside of text fields, dialogs and menus opens the quick capture, which creates an issue with title, type and priority in the epic General of the open project (elsewhere the user picks one). The dialog closes right after, so a toast confirms the new key with a button to open the issue. Single-letter shortcuts check `keyboardShortcuts.ts`, so they never fire while the user types. Empty lists show the shadcn `Empty` component with the action that fills them. The pages of epics and issues have a `loading.tsx` with a `PageSkeleton`, so a click answers at once while the server loads the data; loading files higher up would wrap whole subtrees and show the wrong skeleton. Next.js keeps the scroll position when the new page starts in the viewport, which it always does below the sticky header, so detail pages scroll to the top in their `template.tsx` (`ScrollToTop`), which remounts per page but not for changed search params.

Projects are shown as cards (`ProjectCard`) in a grid, with a dashed `NewProjectCard` as the last tile of the open projects (on their last page). Every project has a color, derived from its key by `hueFor` (`util/`, a fixed list of hues without red), which `ProjectIcon` shows as a tile with the first letter of the key in the sidebar, the cards and the project header. Users get a color the same way from their ID: `UserAvatar` shows their initials on it, as there are no profile pictures yet. Statuses carry a colored dot (`ProjectStatusBadge`): green for active, amber for paused, gray for archived. Labels have their own page (`app/labels/`) under Workspace in the sidebar, since they belong to no project; their color comes from a fixed palette (`LabelColor` in the API, `labels/labelColors.ts` in the web app), each a tinted badge (`LabelBadge`) with a darker text in the light and a lighter one in the dark theme, and issues show them next to the title. Archived projects only appear in the project list, not in the project switcher. Cards next to each other size to their own content. Lists that can grow long in a card show a few entries and expand on demand (e.g. `ProjectMemberOverview`: owners first, five members, then "Show all" with a scroll area). Lists people browse are paginated in the UI: the issue list, the epics of a project, the project list (per view tab, the tab counts come as aliased `totalCount` queries) and the members in the settings, which have a search and "Add members" above the list, so adding someone needs no scrolling; the dialog adds several people with one role at once (`addProjectMembers`, all or none), and the users for the super-admin, with a search above the list. Page and page size live in the search params `page` and `size` (`util/pagination.ts`, 10, 25, 50 or 100; 25 by default, 10 for the members in the settings, whose rows are larger; each list passes its default to `parsePagination`); `ListPagination` below the list shows the size select, the range and the page buttons, a changed size keeps the first entry in view, and a page behind the last one redirects to the last one. Like the search and the filters, the page buttons and the size select navigate with `scroll: false`: the sticky header does not count for Next.js, so with the intro scrolled out of view the default would jump to the top. Lists the web app needs in full (projects in the sidebar, epics as options, labels for the issue form and filter (`fetchLabelOptions`), all members on the overview card and for the add dialog, users to add as members, the few API tokens of the user) are loaded page by page with `fetchAllPages` (`util/`), so nothing is cut off at the largest page of the API; the epic options of a project come from `fetchEpicOptions`. The issue list shows the assignee as an avatar; the assignee field of an issue (`AssigneeSelect`, in forms `AssigneeField`) offers "Unassigned", the members and, in a group of their own, the admins without membership (`fetchAssigneeOptions`); choosing such an admin asks in a dialog first, since it makes them a member. The view tabs of the issue list (All, Focus, Due, Bugs, Open PRs, Assigned to me) live in the search param `view` and combine with its filters, the tab counts come from aliased `totalCount` queries with the same filters; in a view the status filter offers only the open statuses. The page of an epic shows the same `IssueViewTabs`, counting only the issues of the epic (`withinEpic`). The filters of the issue list live in the search params (`issues/issueListParams.ts`): status, type, priority, epic and label take several comma-separated values (`status=all` for no status filter, no status param for the open issues), plus search, page and page size (`size`, left out for the default; it is no filter, so "Reset" keeps it). The filter bar replaces the URL and the page loads the matching issues on the server. Each filter is a `FilterMenu` (dashed button, menu with checkboxes that stays open). `IssueListView` renders filters, list and pagination for the issue list and the page of an epic alike. The project list and the epics of a project have a `ListSearch` above the cards: it writes the search param `search`, which the view tabs and the pagination keep, and a new search starts on the first page. `ListSearch` and the issue filters share `SearchInput` and `useDebouncedSearch`, which applies the search once the user pauses typing. `SearchInput` hides the clear button of the browser for its own `ClearButton`, which is easier to hit and clears the search at once; the project switcher uses it too. It turns red on hover like the other reset actions: "Clear filter" in a `FilterMenu` and the `ResetButton` of the issue filters, which resets search and filters together.

The theme builds on the shadcn preset `b51EUgJ0a` (font Inter) with the style Vega in `globals.css`: neutral gray surfaces and blue (`#2563eb`) as accent color, clearly apart from the red of errors and destructive actions. The sidebar is a step darker than the page surface, cards a step lighter. Everything clickable reacts visibly and quickly (transitions of 100 ms at most, list rows without any; the sticky page header has a plain background, because a backdrop blur repaints on every scrolled frame): buttons get the pointer cursor (set in `globals.css`, Tailwind v4 no longer does it), the primary button lightens and glows on hover, cards lift and tabs underline. The tab underline rests on the border below instead of overlapping it, because with the 17px root font both lines would round to different pixels. The accent is used sparingly: primary buttons, the active tab, focus rings and the logo. The root font size is 17px instead of 16px, so everything measured in rem is a little larger. The theme is light, dark or system, switched with the `ThemeSwitcher` in the sidebar footer (`components/theme/`); the language next to it with the `LanguageSwitcher` (see Translations). The choice lives in the `theme` cookie; the root layout reads it and sets `data-theme` on `<html>` on the server, so no page flashes in the wrong theme. Without the cookie the app follows `prefers-color-scheme`. Each color token is defined once with `light-dark()`, `color-scheme` on `:root` picks the side, and the `dark` variant in `globals.css` covers both the chosen and the system dark mode.

### Forms

Forms use react-final-form like the Dextinity admin, through the components in `web/src/components/form/`, never a plain `<form action>` or react-final-form's `<Form>` directly:

- `FinalForm` - like Dextinity's `FinalForm`: react-final-form state and the HTML `<form>` in one; its children are a function of the form render props (`form`, `values`, `submitting`); `onSubmit` also gets the form API, e.g. to `restart` the form after a successful submit
- `TextField` - label, input and error message; `multiline` renders a textarea
- `SelectField` - label, select and error message for a fixed list of options, each with an optional icon (`OptionSelect`)
- `MultiSelectField` - label and a searchable combobox for several values from a long list, the selected ones as chips (e.g. the people in "Add members"); Escape with the popup closed keeps the selection and closes the dialog, Base UI alone would clear it
- `DateField` - label and `DatePicker` (calendar popover) for a day like `2026-10-29`
- `RichTextField` - label and Markdown editor
- `FormSubmitError` - the error the submit returned, placed where it fits (e.g. above a dialog footer, which reaches the bottom edge of the dialog)

Fields validate themselves while typing: `required` (a value of only spaces counts as empty) and `validate` with the same rules as the API, shared per feature (e.g. `app/projects/projectValidation.ts`). The submit handler calls the Server Action and returns its error as `{ [FORM_ERROR]: error }`.

### Rich Text

Descriptions of projects, epics and issues are Markdown (GFM with task lists), stored as plain text. The API does not parse them. The web app edits and shows them with `RichTextEditor` (Tiptap with `@tiptap/markdown`, `readOnly` for display), in forms through `RichTextField`. Previews of a line or two, like the description on a project card, use `markdownToPlainText`, so they show no Markdown syntax. Only formatting that Markdown can express is offered: bold, italic, code, headings 1 to 3, lists and checklists, which replace sub-tasks. The editor starts on the client (`immediatelyRender: false`), and the styles of the rendered text are the `.rich-text` class in `globals.css`.

### Images

Descriptions link to images in Markdown as `![](/images/<id>)`, a path of the web app. `images/` in the API stores them in the S3 storage under `images/<id>` and keeps an `Image` row per file (project, uploader, type, size). Two REST routes, since images are binary; the web app passes them on with the user's access token:

- `POST /api/projects/:key/images` takes the image as the multipart field `file` and answers with `{ id, url }`. Whoever may edit the epics and issues of the project (`assertCanContribute`) may upload. The type comes from the first bytes (`detectImageType`: PNG, JPEG, GIF, WebP, never SVG, which can carry scripts), not from the name or the type the client sends; at most 10 MB (`MAX_IMAGE_SIZE`). Errors are HTTP statuses: 404 without storage or for a project the user does not see, 403, 413 and 415.
- `GET /api/images/:id` serves an image to whoever sees its project, cached `private` and `immutable`, since an ID never gets other content. A missing image, one whose file is missing in the storage and one of a hidden project all answer 404. The project export leaves out an image whose file is missing.

Without storage the query `imageUploadsEnabled` is false and both routes answer 404. The row is written before the object, so an upload that breaks off leaves a row the cleanup finds. When a project is deleted, its images keep their row with `project` set to null, and nobody sees them anymore. An image belongs to the project it was uploaded to: copied into a description of another project, it only shows for members of the first one.

In the web app, `app/images/[id]/route.ts` serves the images and `app/projects/[key]/images/route.ts` takes the uploads; both pass the request on with `apiFetch` (`util/apiFetch.ts`, which `graphQLFetch` uses too). The upload route only accepts requests whose `Origin` is `WEB_URL`, since route handlers get no origin check like Server Actions. The layout of `/projects/[key]` loads `imageUploadsEnabled` and wraps the project in `ImageUploadProvider`, so every editor inside uploads into that project; editors outside a project (creating a project, quick capture) take no images. With storage the editor uploads pasted, dropped and chosen images (`useImageUploads`, `uploadImage`) and inserts them with the file name as alt text, and the toolbar shows an image button. Without it, pasting an image shows a toast. The `Image` extension of Tiptap is always on, also in read-only editors: without it, saving would turn every image in the Markdown into its alt text (a spec in `richTextExtensions.test.ts` keeps them).

Unused images are deleted by `ImageCleanupService`, every night at 01:00 server time (`@nestjs/schedule`) and with the console command `images:cleanup`: mark and sweep instead of deleting on save, since an upload that is never saved and an image copied into another description have no event that could delete them. One query collects the image IDs in the descriptions of all projects, epics and issues (`/images/<id>`), and every image older than 24 hours that none of them names is deleted, first its object, then its row. An object that cannot be deleted keeps its row, so the next run tries again. A transaction-level advisory lock lets only one instance of the API clean up at a time.

### Project Export

`project-export/` serves a whole project as one ZIP at `GET /api/projects/:key/export`, a backup that needs no database dump (e.g. before deleting a project). Only owners and admins may export (`canManage`), like deleting; a project the user does not see answers 404. REST instead of GraphQL, so the web app passes it on as a download and scripts fetch it with an API token. The file is `plannr-<KEY>-<day>.zip` (`Content-Disposition`) with `project.json` and the images under `images/<id>.<extension>`. The format of `project.json` is `buildProjectExport` in `project-export-format.ts`:

- `version` (`PROJECT_EXPORT_VERSION`, raised whenever a field changes its meaning or goes away) and `exportedAt`
- `project` with its fields, `members` (user and role) and `epics` (General first, then by name), each with its `issues` by number: key, all fields, label names, links, assignee and creator
- `images`: every image the descriptions link to (`findImageIds`) that the user sees (`ImagesService.findVisible`, the rule of `GET /api/images/:id`, so also images copied in from another project the user sees), with its `file` in the archive. Descriptions keep their `/images/<id>` links, the ID connects them. Without a storage the list is empty.
- `users` and `labels`: every user and label the project refers to, once. Users are referenced by email and labels by name, which stay meaningful in another instance, unlike the IDs of this one.

Rights and data are loaded before the first byte; the archive is then streamed (`zipEntries` with fflate), reading one image at a time from the storage, so a large project never sits in memory as a whole. Images are stored without compression, they are compressed already. In the web app, the settings of a project have a section "Export" with a download link (`ProjectExportButton`), and `app/projects/[key]/export/route.ts` passes the file on with `apiFetch`.

### Translations

The web app speaks English and German through next-intl, without the locale in the URL. The `LanguageSwitcher` in the sidebar footer (`components/language/`) stores the choice in the `locale` cookie and refreshes the page; without the cookie ("System") `i18n/request.ts` picks the first supported language of the `Accept-Language` header and falls back to English. The root layout sets `lang` on `<html>` and wraps the app in `NextIntlClientProvider`, so Client Components get the messages of the server.

- Every text a user sees comes from `web/messages/en.json` and `de.json`, grouped by feature (e.g. `issueFields`, `projectSettings`). English is the source: `i18n/appConfig.d.ts` builds the key types from it, so a wrong key fails `tsc`, and a test checks that `de.json` has the same keys. ESLint keeps the keys sorted.
- Server Components that are `async`, Server Actions and pages use `getTranslations`/`getFormatter` from `next-intl/server`, all other components `useTranslations`/`useFormatter`. Messages use ICU syntax: `{name}` for values, `plural` for counts, tags like `<code>` with `t.rich`.
- Option lists keep only their values (e.g. `ISSUE_STATUSES`), the labels come from a namespace named like the type (`issueStatus.todo`); `useIssueSelectOptions` builds the translated select options of issues.
- Dates use the named formats of `i18n/formats.ts`: `date` for moments like `createdAt`, `day` for days without time like due dates (in UTC, so they never shift).
- Input errors of the API come with a `reason` and `params` (see API Module Structure); `runMutation` shows them through `translateApiError` with the text of `apiErrors.<reason>`, lists in `params` (e.g. names) formatted for the language. A reason without a text keeps the English message of the API. The fallback messages of the Server Actions are the namespace `errors`.

### File Naming

- API: kebab-case with the Nest suffix (`project-member.entity.ts`, `projects.service.ts`)
- Web: React components in PascalCase (`CreateProjectDialog.tsx`), other modules in camelCase (`graphQLFetch.ts`)

### shadcn/ui Components

Add a component with `npx shadcn add <name>` in `web/`, then:

- Rename the file to PascalCase (`button.tsx` → `Button.tsx`) and fix the imports, including those inside the new component (`@src/components/ui/Button`).
- Don't let shadcn overwrite an existing component. Only after switching the style, reinstall all components with `--overwrite` and repeat these steps.
- Hooks go to `web/src/hooks/` in camelCase (`use-mobile.ts` → `useIsMobile.ts`).
- On a case-insensitive file system shadcn asks to overwrite `button.tsx` (it means `Button.tsx`); answer no, e.g. `yes n | npx shadcn add calendar`.
- `shadcn init` and `shadcn add` may rewrite `package-lock.json`. Revert changes that no `package.json` change asked for and run `npm ci`; restart the web dev server afterwards, Turbopack does not recover from a replaced `node_modules`.
- Replace `import * as React from "react"` with named imports (ESLint forbids the namespace import).
- Run `npm --prefix web run lint:fix`; knip ignores unused exports in `components/ui/`.

## Pull Requests

Write every pull request description with these sections, in English:

- `## Task`: the task this PR resolves, in the wording you were given
- `## Overview`: in two or three sentences, what this is about and what the PR does
- `## Before`: the state before this PR (behaviour, look, problem)
- `## After`: the state after this PR
- `## Testing` (only if needed): how you verified the change
- `## Follow-ups` (only if needed): open points, known limitations, next steps

Show `Before` and `After` with screenshots wherever the change is visible (UI, layout, output). Images never go into the feature branch: commit them to the branch `assets` of this repository and push it directly, without a pull request. `assets` is never merged.

- Path: `pr/<feature-branch>/<before|after>-<n>.png`
- Work on it through a separate worktree, so the feature branch stays clean: `git worktree add ../assets assets`, or the first time `git worktree add --orphan -b assets ../assets`
- Embed with `![<what it shows>](https://github.com/Rxphee/plannr/blob/assets/pr/<feature-branch>/<file>?raw=true)`

## References

Tooling and conventions follow Atrium, a Dextinity project, but Plannr does not use Dextinity. Project concept, data model and decisions live outside this repository.
