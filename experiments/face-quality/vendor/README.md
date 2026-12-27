# Vendored files

All files are loaded locally (no CDN). Do not edit them.

## @mediapipe/tasks-vision 0.10.35

- Source: npm package `@mediapipe/tasks-vision@0.10.35` (`npm pack`, version pinned)
- Package tarball sha256: `84597a25e13d123b5f4cbe768bb72e97a2c28c7a465f0ace287d8cbe5246bff0`
- Why 0.10.35: from 1.0 on the package sends usage statistics to
  odml.pa.googleapis.com. Do not update to 1.x without checking for telemetry.
  (`grep -c odml vendor/vision_bundle.mjs` must print 0.)
- License: Apache-2.0 (`LICENSE` kept from the earlier vendoring; the 0.10.35 package
  contains no LICENSE file)
- Only the files needed in the browser are checked in. The bundle loads
  `vision_wasm_internal.js/.wasm` by default (the `_module_` variant is not used).

| File | sha256 |
|---|---|
| `vision_bundle.mjs` | `55d7ab624fbb70dcc5adc4ae6d7ea9cfcb569139d3dbfbf2b1deafcb966bc0fe` |
| `wasm/vision_wasm_internal.js` | `e7fd9858e8e8f221d9b96eddc11f8e077f263e0b7bbd79d3cbe882b134274f8c` |
| `wasm/vision_wasm_internal.wasm` | `6a5c64584c2ab61c763b6e204afbdbc7ce1caf7f5216187322bca8df94f646bc` |
| `LICENSE` | `8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8` |

## face_landmarker.txt

- Model: MediaPipe Face Landmarker `face_landmarker.task` (float16, version 1),
  stored as base64 text (single line, `base64 -w0`) because the web host does
  not serve `.bin` files; `detect.js` decodes it in the browser
- Source: https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
- Mirror (not used): https://huggingface.co/litert-community/MediaPipe-FaceLandmarker/resolve/main/face_landmarker.task
- sha256 of the decoded file (`base64 -d face_landmarker.txt`): `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff` (3758596 bytes decoded)
- License: Apache-2.0 according to the model page
  https://huggingface.co/litert-community/MediaPipe-FaceLandmarker (`license: apache-2.0`).
  The Google storage URL itself carries no license text; the Google model card
  was not checked separately.
