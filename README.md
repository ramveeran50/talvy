# TALVY

**Learn English in your own language.** TALVY helps Indian learners turn an
English thought into a clearer sentence and understand the correction in their
own language. Many learners can recognise a correction without understanding an
English-only explanation; TALVY pairs English practice with native-script teaching.

**Current scope:** multilingual English text practice with Sarvam 105B, English
audio playback with Bulbul, sentence meanings with Mayura, and a backend Saaras
speech-to-text upload endpoint. Browser voice recording, authentication, and
saved history are not implemented.

- **Public application URL:** <https://talvy-mocha.vercel.app>
- **Demo video URL:** Not yet published.
- **Local development only:** <http://127.0.0.1:5173/> (not a public application).

## Live Demo

- [Try TALVY Live](https://talvy-mocha.vercel.app)

## Ten explanation languages

All ten IDs are shared by backend validation, the API-fed picker, tutor prompts,
native explanation rendering, and Mayura target-code selection. No language is
silently replaced with Tamil. English corrections, natural suggestions and the
practice reply deliberately stay in English; explanations and optional sentence
meanings use the selected language. English playback works with any selection.

| Language | Native name | App ID | Correction + native explanation | Sentence meaning |
| --- | --- | --- | --- | --- |
| Tamil | தமிழ் | `ta` | Sarvam 105B | Mayura |
| Hindi | हिन्दी | `hi` | Sarvam 105B | Mayura |
| Telugu | తెలుగు | `te` | Sarvam 105B | Mayura |
| Kannada | ಕನ್ನಡ | `kn` | Sarvam 105B | Mayura |
| Malayalam | മലയാളം | `ml` | Sarvam 105B | Mayura |
| Bengali | বাংলা | `bn` | Sarvam 105B | Mayura |
| Marathi | मराठी | `mr` | Sarvam 105B | Mayura |
| Gujarati | ગુજરાતી | `gu` | Sarvam 105B | Mayura |
| Punjabi | ਪੰਜਾਬੀ | `pa` | Sarvam 105B | Mayura |
| Odia | ଓଡ଼ିଆ | `or` | Sarvam 105B | Mayura |

Provider codes stay separate from these IDs: for example, Mayura uses `od-IN`
for Odia while realtime Saaras metadata uses `or-IN`. See the immutable
[registry](apps/api/app/core/languages.py) and [validation evidence](docs/hackathon-validation.md).
Passing schema/script checks is not a guarantee of fluent or accurate teaching.

## Sarvam products actually connected

| Product / model | Working application flow | Backend boundary |
| --- | --- | --- |
| Sarvam 105B / `sarvam-105b` | English correction, native explanations, optional phrasing, English practice reply | `POST /api/tutor` |
| Saaras / `saaras:v4` | Short audio upload → transcription; backend only | `POST /api/transcriptions` |
| Bulbul / `bulbul:v4-flash` | Corrected English → generated WAV → browser audio controls | `POST /api/speech` |
| Mayura / `mayura:v1` | Corrected English → meaning in the selected Indian language | `POST /api/translations` |

Playback and translation run only when requested, not on every tutor submission.
They are separate from grammar feedback and do not fabricate a result on failure.
The implementation uses the official [Bulbul](https://docs.sarvam.ai/api-reference/text-to-speech/convert),
[Mayura](https://docs.sarvam.ai/api-reference/text/translate-text), and
[Chat Completions](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2) contracts.

## Architecture and workflow

```text
React workspace → FastAPI validation → Sarvam 105B → validated feedback
                                        ↓ selected language registry
Corrected English → optional Mayura meaning / optional Bulbul WAV → browser
Short audio upload → existing Saaras service → validated transcription
```

React, Vite, TypeScript, Tailwind, Motion and Lucide power the existing frontend.
FastAPI, Pydantic and HTTPX implement backend validation and provider requests.
No database, new SDK, queue, or additional service is needed. Keys never reach
the browser. Native scripts use Noto fonts; light/dark themes remain shared.

Open <http://127.0.0.1:5173/practice> for real text feedback in any of the ten
supported explanation languages. See [the text tutor guide](docs/text-tutor.md)
for setup, the API contract, testing, and limitations.

See [the speech-to-text guide](docs/speech-to-text.md) to configure the backend
Sarvam key, transcribe a short recording, and run offline integration tests.

## What you need

- Node.js 24.15+ LTS with npm (or Node 22.22.2+ for the locked test dependencies).
- Python 3.11 or newer. The initial setup is verified with Python 3.13.
- Two terminal windows: one for the frontend and one for the backend.

Run commands from the indicated folder. Windows examples use PowerShell and
`npm.cmd` to avoid PowerShell execution-policy issues with `npm.ps1`.

## Folder guide

```text
talvy/
  apps/
    web/       React + Vite + TypeScript + Tailwind
    api/       Python + FastAPI
  docs/        Architecture notes
  .gitignore   Secrets and generated files excluded from Git
  README.md    This setup guide
```

See [the architecture guide](docs/architecture.md) for each folder's purpose.
The apps have separate dependencies; there is no root install command.

## 1. Set up the backend

From the project root:

```powershell
cd apps/api
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -c requirements.lock .
Copy-Item .env.example .env
```

The virtual environment keeps this project's Python packages separate from
your other projects. The install command installs the local backend package
and uses the verified dependency versions in `requirements.lock`.
You do not need to activate the environment or change PowerShell settings.

If the environment and dependencies already exist, skip creation and installation.
Copy `.env.example` only on first setup so you do not overwrite local settings.
No API key is required for health, language metadata, or offline tests. Real
transcription, tutoring, playback and translation require `SARVAM_API_KEY` in
`apps/api/.env` only.

Backend environment example (leave the example key blank; set your real key only locally):

```dotenv
SARVAM_API_KEY=
TALVY_SARVAM_STT_TIMEOUT_SECONDS=45
TALVY_SARVAM_TUTOR_TIMEOUT_SECONDS=45
TALVY_SARVAM_LEARNING_TIMEOUT_SECONDS=45
```

Frontend public configuration contains only `VITE_API_BASE_URL=http://127.0.0.1:8000`.

Start the backend from `apps/api`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Health check: <http://127.0.0.1:8000/health> returns `{"status":"ok"}`.
- Interactive API documentation: <http://127.0.0.1:8000/docs>.
- Transcription: `POST /api/transcriptions` with a multipart audio `file`.
- Explanation languages: `GET /api/languages`.
- Text feedback: `POST /api/tutor` with `text` and `explanation_language`.
- English audio: `POST /api/speech` with `text` (up to 2,500 characters).
- Sentence meaning: `POST /api/translations` with `text` and `explanation_language` (up to 1,000 characters).
- `/` intentionally has no endpoint and returns 404.

Leave this terminal running. `--reload` restarts the backend when Python files change.

## 2. Set up the frontend

Open a second terminal at the project root:

```powershell
cd apps/web
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run dev
```

Skip `npm.cmd ci` if dependencies are already installed. Copy the environment
example only on first setup. Open <http://127.0.0.1:5173> for the landing page
or <http://127.0.0.1:5173/practice> for text practice.

`VITE_API_BASE_URL` configures the practice workspace's backend address.
Restart Vite after changing `.env` values.

## 3. Test and demonstrate

From `apps/web`:

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
```

`build` checks TypeScript and writes production assets to `dist/`.
To view those assets locally, run `npm.cmd run preview` and open
<http://127.0.0.1:4173>. Preview is a local build check, not a production server.

From `apps/api`:

```powershell
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

With the backend running, another terminal can check it:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```

Stop either server with **Ctrl+C** in its terminal.

For explicit live verification of all ten languages and all four products,
start both apps, then run from `apps/api`:

```powershell
.\.venv\Scripts\python.exe scripts/verify_hackathon.py --live
```

This consumes provider credits for synthetic examples. It saves selected,
non-personal application results in `docs/evidence/live-validation.json`;
offline tests never call Sarvam. Evidence and known limitations are documented
in [the hackathon validation report](docs/hackathon-validation.md).

Demo order: choose a language → submit an incorrect English sentence → read the
correction and native explanation → prepare/play English audio → request the
sentence meaning → repeat with another language. The landing preview is clearly
labelled as a prewritten example and is not evidence of a live API call.

### Screenshots from the real local application

These captures use synthetic English practice sentences with real provider
feedback. They are local validation evidence, not screenshots of a deployment.

<details>
<summary>Tamil: correction, native explanation, Mayura meaning and playable Bulbul audio</summary>

![Tamil learning and real audio playback](docs/evidence/screenshots/tamil-learning.jpg)

</details>

<details>
<summary>Punjabi: Gurmukhi explanations and sentence meaning</summary>

![Punjabi learning](docs/evidence/screenshots/punjabi-learning.jpg)

</details>

<details>
<summary>Odia: native explanation and translation, including mobile light theme</summary>

![Odia learning](docs/evidence/screenshots/odia-learning.jpg)
![Odia mobile light theme](docs/evidence/screenshots/odia-mobile-light.jpg)

</details>

## macOS and Linux equivalents

Use `python3` to create the environment and `.venv/bin/python` instead of
`.\.venv\Scripts\python.exe`. Use `npm` instead of `npm.cmd`, and
`cp .env.example .env` instead of `Copy-Item`. Other arguments stay the same.
Revalidate locked Python dependencies when using another platform or Python version.

## Environment files and secrets

- Commit `.env.example` files with safe examples only.
- Real `.env` files, virtual environments, `node_modules`, build output, logs,
  and temporary recording directories are ignored by Git.
- All `VITE_*` values become public browser configuration. Never place an API key there.
- Sarvam keys belong only in `apps/api/.env` or backend hosting secrets.
- Git ignore rules do not remove a secret that was already committed; revoke
  any accidentally published key.

## Common startup problems

- **Port already in use:** stop the existing process using port 5173 or 8000.
  Vite uses a fixed port so it matches the backend's allowed origins.
- **Browser rejects API access later:** match the browser origin exactly in
  `TALVY_CORS_ORIGINS`, a JSON list in the backend `.env`, and restart the backend.
- **Python cannot import `app`:** run Uvicorn from `apps/api` using its virtual
  environment's Python executable.
- **Node version warning:** install a supported Node version, then rerun `npm.cmd ci`.

## Remaining scope

Saaras transcription remains backend-only. English-to-native sentence meaning
does not provide a general two-way translation workspace. English TTS does not
claim native-language narration. Voice recording, authentication, Supabase,
saved history and progress remain future work. Keep paid API endpoints in a
controlled demo until access and spend limits are implemented. Public deployment
and a published demo video are still required for a complete hackathon submission.
