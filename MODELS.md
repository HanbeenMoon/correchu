# Language models

[한국어 요약은 아래에 있어요](#한국어-요약)

The app is complete without any model. A model pack is an optional download, started by you on the first start or from **Settings > Models**, for Apple silicon Macs. The list the app uses is [`models/manifest.json`](models/manifest.json).

## Asking questions

The button at the top right, or the `/` key, opens a sheet where you type a question.

**Without a model** the app answers from fixed text and rules: how to do a movement, today's plan, your own past visits and values, and how to use the app. It can offer to change your time, areas, equipment, level or how much is measured; nothing changes until you press the button. When it has nothing on a question, it says so.

**A model adds** understanding of freer wording and an answer in its own words. The first suggested question on a result screen asks it to explain that record.

## Packs

| Pack | Model files | Download | Memory | Free disk |
| --- | --- | --- | --- | --- |
| `light` (small) | Gemma 4 E4B, QAT Q4_0 | 5.2 GB | 16 GB | 8 GB |
| `standard` (medium) | Gemma 4 12B, QAT Q4_0 | 7.0 GB | 24 GB | 10 GB |
| `pro` (large) | Gemma 4 26B A4B, Q8_0, with draft model | 27.3 GB | 48 GB | 30 GB |

Each download includes the llama.cpp server (release `b13368`, about 18 MB). Sizes are in decimal gigabytes.

## What a model never decides

Fixed rules decide safety, never the model.

- Words about pain, numbness, weakness, chest pain, breathing or dizziness, and questions about conditions, medicines or whether your body is all right, get a fixed answer. No model is asked.
- It cannot change a setting or the plan, and cannot stop or start exercise.
- Its answer is checked before it is shown: length and politeness, blocked words, claims that something gets better, numbers it was not given, other exercises and devices. An answer that fails twice is replaced by the app's own.

A model can still be wrong. Read what it says as a description, not as advice.

## What a model is given

Your question and the last three exchanges, the app's texts about movements, what is on the screen, today's plan, recent visits (including your pain scores and next-day answers), your values against your own usual, your settings and the goals you typed. No pictures, video, joint positions or notes. It runs on your Mac, so none of this leaves it.

## Where the files come from, and their licences

Files are downloaded from the publisher to your Mac. This repository does not contain or mirror them.

| Pack | Source (pinned to a commit) | Licence |
| --- | --- | --- |
| `light` | <https://huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf/tree/4b4a2c1d584be7264f87aac328a1bc739ce81b6c> | Apache-2.0 |
| `standard` | <https://huggingface.co/google/gemma-4-12B-it-qat-q4_0-gguf/tree/29d097773436b69ff9feafd636ab4cf873786537> | Apache-2.0 |
| `pro` | <https://huggingface.co/ggml-org/gemma-4-26B-A4B-it-GGUF/tree/1ca99aae748b4b01f609fa51eb23682ee5f00b85> | Apache-2.0 |
| llama.cpp | <https://github.com/ggml-org/llama.cpp/releases/tag/b13368> | MIT, Copyright (c) 2023-2026 The ggml authors |

The licence links are shown before you download.

## How a download is checked

- Every file has a fixed address, size and SHA-256 in the manifest. A file is used only if size and SHA-256 match. A file that passed counts as checked until its size, times or inode change; then it is read again before the model starts.
- Redirects are followed only to the Hugging Face and GitHub download hosts on a fixed list, over HTTPS.
- Free space is checked first. When the connection drops, the download waits and goes on where it was. Closing the window does not stop it. If you quit the app, the download goes on the next time you open it, unless you paused it.
- On an iPhone or Android hotspot (recognised by the usual router addresses) the download waits unless you choose to continue.

## How it runs

The server is started on your Mac, listens on a private local socket protected by a random key, is told to stay offline, and is stopped after five minutes without use and when the app closes.

## Removing a pack

Settings > Models > choose the pack > delete. This removes the model files. The small llama.cpp download stays in `~/Library/Application Support/Correchu/models`; delete that folder while the app is closed to remove it too.

## 한국어 요약

- 모델이 없어도 운동 기능은 모두 써요. 첫 실행이나 설정의 **모델**에서 직접 누를 때만 받아요. 창을 닫아도 계속 받고, 앱을 끝내면(⌘Q) 다음에 켤 때 이어서 받아요. Apple 칩 맥에서만 돼요.
- 작은 모델은 메모리 16GB, 보통 모델은 24GB, 큰 모델은 48GB가 필요해요. 모두 Gemma 4이고 라이선스는 Apache-2.0이에요. 실행에는 llama.cpp(MIT)를 써요.
- 받은 파일은 정해 둔 SHA-256과 같을 때만 써요.
- 오른쪽 위 버튼이나 `/` 키로 물어봐요. 모델이 없으면 앱에 적어 둔 답과 규칙으로 답하고, 모델이 있으면 말을 더 자유롭게 알아듣고 풀어서 답해요.
- 통증, 저림, 숨참 같은 말에는 모델보다 먼저 정해 둔 규칙이 답해요. 모델은 설정을 바꾸지도, 멈출지를 정하지도 않아요. 모델의 답도 틀릴 수 있어요.
- 지우기: 설정 > 모델에서 묶음을 지우세요.
