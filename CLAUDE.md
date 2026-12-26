# CLAUDE.md

Guidance for AI assistants and contributors working on this repository.

## Overview

Nextcloud app for collaborative photo review, voting and cleanup.

- Requires PHP 8.1-8.4 and Nextcloud 28-35 (see `appinfo/info.xml`).
- Backend: `lib/` (Controller, Service, Command, Cron, Migration).
- Frontend: `js/src` (Vue 3, TypeScript, Pinia, Vite, Tailwind).

## Build

```bash
cd js && npm ci && npm run build
```

- Vite writes to `js/collaborativephotocleanup/` (gitignored).
- The `postbuild` script copies the bundle to
  `js/collaborativephotocleanup-main.js`. That file IS committed and is
  loaded by `templates/main.php`.
- Always commit the rebuilt bundle together with the source changes.

## Checks

- `npm run type-check` in `js/` (30 known errors in v1.0.32; do not add new ones).
- `php -l` on every changed PHP file.
- There are no automated tests yet.

## Release

1. Bump the version in `appinfo/info.xml` and `js/package.json`.
2. Bump `CACHE_NAME` (`photocleanup-vN`) in `sw.js` AND `js/public/sw.js`.
   The two files are not identical, so edit each one separately.
3. Update `CHANGELOG.md`.

## Known limitations

- The face count currently comes from EXIF MakerNote/XMP data only
  (`PhashComputeJob::countFaces`, `ClusterService::countFacesFromEXIF`).
  It does not use the Recognize app.

## Rules

- The app never deletes photos automatically. Users vote and confirm.
- One goal per branch. Changes reach `main` only via pull request.
- Released migrations in `lib/Migration` are never edited. Add a new one.
- No secrets or private host names in the repo.
