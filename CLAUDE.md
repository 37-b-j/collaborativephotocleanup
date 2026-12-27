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

## Face rating (`js/src/faceRating/`)

- `score.ts` (scores, `splitCluster`), `series.ts` (`rankSeries`, stars, pure),
  `seriesUi.ts` (main button texts, swipe rule, `keyAction` keyboard mapping), `flow.ts` (queue, counters,
  vote merge with the server, undo plan; pure),
  `detect.ts` (MediaPipe Face Landmarker, only at the boxes from Recognize),
  `cache.ts` (IndexedDB), `settings.ts`, `useFaceRating.ts`.
- `@mediapipe/tasks-vision` is pinned to exactly 0.10.35: from 1.0 on the
  package sends usage statistics. Do not upgrade without review.
- WASM files live in `js/mediapipe/` (copied by `npm run mediapipe`), the
  model is served by `GET /api/v1/face-model`.
- Unit tests: `npm test` in `js/` (vitest).

## Checks

- `npm test` in `js/` must pass.
- `npm run type-check` in `js/` must report 0 errors.
- `php -l` on every changed PHP file.
- `composer install && composer test` must pass (PHPUnit, `tests/Unit/`).

## Release

1. Bump the version in `appinfo/info.xml`, `js/package.json` and
   `js/package-lock.json` (top-level `version` and `packages[""].version`).
2. Bump `CACHE_NAME` (`photocleanup-vN`) in `sw.js` AND `js/public/sw.js`.
   The two files are not identical, so edit each one separately.
3. Update `CHANGELOG.md`.

## Known limitations

- The face count comes from the Recognize app (`recognize_face_detections`,
  via `FaceCountService`), counted per logged-in user. Every detected face
  counts, also without name or cluster. Without Recognize (or before it has
  analysed a photo) the face count is 0 and the largest image becomes the
  favorite. The `face_count` column in `photocleanup_clusters` is no longer
  read or written.
- Several photos can be favorites (`favorites` in the cluster API) when they
  share the highest face count (at least 1). Without faces only the largest
  photo is a favorite.
- The background scan (`PhashComputeJob`) only hashes images under `files/`
  and `__groupfolders/` (without group folder trash and versions). Images in
  other storages (e.g. external storage outside these paths) are only hashed
  on demand when a folder is opened or scanned.

## Rules

- The app never deletes photos automatically. Users vote and confirm.
- One goal per branch. Changes reach `main` only via pull request.
- Released migrations in `lib/Migration` are never edited. Add a new one.
- No secrets or private host names in the repo.
