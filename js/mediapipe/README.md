# MediaPipe WASM files

Loaded locally by `src/faceRating/detect.ts` (no CDN). Do not edit these files.

- Source: npm package `@mediapipe/tasks-vision`, version **0.10.35** (pinned with `--save-exact`),
  folder `wasm/`. Copied by `npm run mediapipe` (runs in `postbuild`).
- Why 0.10.35: from 1.0 on the package sends usage statistics. Do not update to 1.x
  without checking for telemetry (`grep -c odml collaborativephotocleanup-main.js` must print 0).
- License: Apache-2.0 (Google LLC, MediaPipe).
- The face model is served by the app route `api/v1/face-model` (`resources/face_landmarker.task`).

| File | sha256 |
|---|---|
| `vision_wasm_internal.js` | `e7fd9858e8e8f221d9b96eddc11f8e077f263e0b7bbd79d3cbe882b134274f8c` |
| `vision_wasm_internal.wasm` | `6a5c64584c2ab61c763b6e204afbdbc7ce1caf7f5216187322bca8df94f646bc` |
