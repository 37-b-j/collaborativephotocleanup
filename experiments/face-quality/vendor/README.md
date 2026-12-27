# Vendored files

All files are loaded locally (no CDN). Do not edit them.

## @mediapipe/tasks-vision 1.3.0

- Source: npm package `@mediapipe/tasks-vision@1.3.0` (`npm pack`, version pinned)
- Package tarball sha256: `3cd0ef3e0e24d772580eb79c021c971d6efa0f8406bd72ae0c5b46acc9209e7a`
- License: Apache-2.0 (see `LICENSE`, copied from the package)
- Only the files needed in the browser are checked in. The bundle loads
  `vision_wasm_internal.js/.wasm` by default (the `_module_` variant is not used).

| File | sha256 |
|---|---|
| `vision_bundle.mjs` | `3fafd86d571630b39ca04db9b4c86e78b08cee5aade8896f67e6adc806c058f6` |
| `wasm/vision_wasm_internal.js` | `63ccda62678e13d5070d638e067406717c299a6e72936979d7c6efc4ae9c272d` |
| `wasm/vision_wasm_internal.wasm` | `c17c385bfc0000852dacf350f92c19a0e4bc353c2e17d96a866259bc9f68fe8e` |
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
