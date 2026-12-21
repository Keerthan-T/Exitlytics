# Exitlytics • 13D deployment preparation

This updated installer targets the Phase 13A–C project layout and preserves local npm run dev. It does not create an account, deploy anything, purchase hosting or modify MongoDB records. It keeps the existing Gmail code unchanged. The container does not import any local .env files.

## Windows

Extract the ZIP once into a temporary folder. Open PowerShell at the root that contains backend, frontend, dashboard and package.json. Change the installer path below if needed.

    node .\Exitlytics_13D\install.cjs
    node .\Exitlytics_13D\install.cjs --apply
    npm run check:deploy
    npm run test:exits
    npm run build:deploy
    npm run dev

Preview does not write files. Unsupported source patterns stop installation before writing. Applying saves originals under your home directory in Exitlytics-backups. To reverse, stop servers, review new-files.txt in the backup and remove only those new files if unchanged. Copy backed-up originals back to the same relative paths. Leave .env files intact.

After installation, move the temporary Exitlytics_13D folder outside the repository. Keep the installed scripts, both Dockerfile.exitlytics files, backend production helper and tests. Review git status --short and git diff before committing. Exclude local environment files, credentials, user data and build directories. Check git ls-files -- '*.env' '*.env.*' for tracked configuration and review locally. Rotate any real credentials exposed previously.

## Local verification

check:deploy uses ephemeral HTTP servers, mock session storage and temporary HTML. It tests origin validation, account reads, rejected origins, secure logout cookies and static routing. test:exits uses the separate Phase 12 tests. build:deploy runs each installed CRA build and checks its output paths. It replaces generated build folders. It requires installed dependencies in each application folder. It does not build Docker or connect to Atlas. Keep local development on ports 3000, 3001 and 3002. Leave NODE_ENV unset in local shells.

## Hosting plan for the next phase

Use one HTTPS web service with its build context at the repository root. Specify Dockerfile.exitlytics explicitly. Optional Docker build on a machine with Docker installed:

    docker build -f Dockerfile.exitlytics -t exitlytics:13d .

The Docker build requires committed package-lock.json files for all three apps, standard CRA output folders, matching case for Linux imports and backend/python/requirements.txt. It installs Python and the market dependencies. The image runs as the node user. The hosting proxy must enforce HTTPS and forward traffic to the container. Keep direct container access private.

Set runtime variables on the host, never inside React:
- PUBLIC_ORIGIN equal to the exact public HTTPS origin, for example https://exitlytics.example.org with no trailing slash.
- MONGODB_URI using a dedicated Atlas database user with the required access to exitlytics. Use a separate staging cluster for tests. Limit Atlas network access to the hosting service's outbound addresses.
- PORT supplied by the host, default 8080. The image sets NODE_ENV=production and PYTHON_EXECUTABLE.

Use /api/health for readiness. Test /, /dashboard/?auth=signup, /dashboard/?auth=login and sign-out. Try a synthetic workbook, reopen the saved report, refresh quotes and inspect IPO history. Confirm requests use the public host and do not call localhost. Test a second account before importing real data. The existing login throttle uses the socket address, so clients behind one proxy can share a limit. Review provider proxy configuration before broad rollout. Review public market API rate limits, container memory for password hashing and Python, and hosting costs before launch.

This package was tested against available earlier code with simulated database access and static fixtures. Production React builds, container build, TLS and live provider connectivity remain to be validated in the actual checkout and hosting environment.

## Changes after 13A–C

Use this package instead of the earlier Deploy ZIP. Before applying, verify you have committed the previous phase and have a clean local project. The two installer versions use different deployment scripts. If an earlier deployment file conflicts, the preview stops before any writes. Keep the two installed Dockerfile.exitlytics files, scripts/check-assets.cjs and docs/Exitlytics-13D.md. Move the temporary installer directory outside the repository before staging.

For a standard 13A–C installation, npm run check:build now calls npm run build:deploy so future builds use the correct dashboard path. npm run check:assets repeats the asset check without rebuilding. It checks referenced local JS, styles, icons and JSON in the two HTML files, plus the PDF reader and worker if the reader is present. It does not check every dynamically loaded asset. The Docker build runs this check too.

Run npm run check:abc as well as the four routing and account tests. Keep your existing local .env files unchanged. No hosting subscription is needed for these checks.
