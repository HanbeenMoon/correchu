# Vendored files

Kept in the repository so that the app runs without a network. Listed for licences in [THIRD_PARTY.md](../THIRD_PARTY.md). `tests/security.test.mjs` checks the hashes below.

| Files | From | Licence | Changed |
| --- | --- | --- | --- |
| `mediapipe/vision_bundle.mjs`, `mediapipe/wasm/vision_wasm_internal.*` | npm `@mediapipe/tasks-vision` 0.10.35 | Apache-2.0 ([text](mediapipe/LICENSE), [NOTICE](mediapipe/NOTICE)); the 0.10.35 package ships neither, both are kept from 1.5.0 | `vision_bundle.mjs`: the closing `sourceMappingURL` comment removed. Wasm files as published |
| `models/pose_landmarker_full.task`, `models/pose_landmarker_lite.task` | Google MediaPipe model storage, float16/1 | Apache-2.0 (model card "BlazePose GHUM 3D") | no |
| `models/face_landmarker.task` | Google MediaPipe model storage, float16/1 | Apache-2.0 (model card "Face Mesh V2") | no |
| `jsqr/jsQR.js` | npm `jsqr` 1.4.0 (`dist/jsQR.js`) | Apache-2.0 ([text](jsqr/LICENSE)) | no |
| `qrcode/qrcode.mjs` | npm `qrcode-generator` 2.0.4 (`dist/qrcode.mjs`) | MIT (file header, [text](../licenses/qrcode-generator-MIT.txt)) | no |
| `fonts/PretendardVariable.woff2` | npm `pretendard` 1.3.9 | SIL OFL 1.1 ([text](fonts/LICENSE.txt)) | no |

**Stay on MediaPipe 0.10.35.** The 1.x line sends usage metrics to Google ([RESEARCH.md](../RESEARCH.md#tested-here)).

## SHA-256

```
a49662816f15f3e2ab2230c37504d411b7e2e7c63322f2c148127ab5ba13ba42  mediapipe/vision_bundle.mjs
e7fd9858e8e8f221d9b96eddc11f8e077f263e0b7bbd79d3cbe882b134274f8c  mediapipe/wasm/vision_wasm_internal.js
6a5c64584c2ab61c763b6e204afbdbc7ce1caf7f5216187322bca8df94f646bc  mediapipe/wasm/vision_wasm_internal.wasm
8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8  mediapipe/LICENSE
4e36ba5fb102f4d1566a0cfe3bb738c7e5e9408128014b570fae0361d98d7761  mediapipe/NOTICE
64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff  models/face_landmarker.task
4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad  models/pose_landmarker_full.task
59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a  models/pose_landmarker_lite.task
bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859  jsqr/jsQR.js
c6596eb7be8581c18be736c846fb9173b69eccf6ef94c5135893ec56bd92ba08  jsqr/LICENSE
ea91d7118a5395289170da848b7c6758b996163bfbccf312591ab65a4911b7c0  qrcode/qrcode.mjs
9599f12fd42fc0bce1cd50b47a0c022e108d7aa64dd0d1bb0ed44f3282d900b4  fonts/PretendardVariable.woff2
b04538c9abec39a3db75108cf0af0fd9c77032fe8aa2cf38345b4d250e98e38e  fonts/LICENSE.txt
```
