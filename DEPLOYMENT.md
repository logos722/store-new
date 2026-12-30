# Production deployment

The server infrastructure and full Russian runbook live in the backend repository under `deploy/RUNBOOK.md`.

- Use Node.js from `.nvmrc`; `npm ci`, `npm run lint`, `npm run build`, `npm run typecheck` must pass.
- After `npm ci`, run `npm run check:environment` to verify the exact Node version and every direct installed dependency against the lockfile. `npm ls --depth=0` must also report no missing, invalid or extraneous dependencies.
- After building, run `npm run smoke:product`. It starts a production Next process and a local fixture backend on temporary loopback ports, checks `/health` and product rendering/metadata/breadcrumbs, and stops both processes. No live backend or real orders are used.
- Docker creates Next.js standalone output and runs `node server.js` as user `node`. A live backend is not required at build time.
- Montserrat is bundled under `src/app/fonts` with its OFL license and loaded through `next/font/local`; builds do not download Google Fonts.
- Public `NEXT_PUBLIC_*` values are Docker build arguments, never secrets. Change them by rebuilding the image. The workflow exposes analytics IDs as repository Variables, disabled by default.
- `API_BASE_URL` is server runtime configuration (`http://backend:5000` in Compose). It is not exported through next.config. Browsers use same-origin `/api/...`.
- Nginx routes `/api/` and `/images/` to Express. Existing Next route handlers remain useful for local frontend development, where `API_BASE_URL=http://localhost:5000`. Staff `/api/admin/me` and `/api/admin/session` have local handlers preserving cookies, Origin and CSRF; backend `PUBLIC_URL` must equal the browser origin and local HTTP requires backend `NODE_ENV=development`. Buyer auth/images still need an equivalent reverse proxy. See [.agents/admin-access.md](.agents/admin-access.md) for the staff session and HTTPS checks.
- Health endpoint: `/health`. Product/category SSR awaits Next.js 15 Promise params and calls the internal backend instead of fetching through the public domain.
- CI publishes `ghcr.io/logos722/store-new:<commit SHA>` after checks, deploys its digest over SSH with a pinned host key, and does not stop the entire Compose project.
- Configure the `production` GitHub Environment Secrets `SSH_HOST`, `SSH_USER=gelion-deploy`, `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS`. Read the backend runbook before the first release; rotate the key exposed by the former debug workflow step.
- Security overrides pin patched PostCSS/minimatch transitives while remaining on Next.js 15.5. Recheck `npm audit` when updating lockfiles.
