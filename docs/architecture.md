# TALVY architecture

TALVY uses one repository with two independently runnable applications.

| Folder | Purpose |
| --- | --- |
| `apps/web` | React, Vite, TypeScript, and Tailwind frontend. |
| `apps/web/public` | Custom T/sound-wave favicon and theme bootstrap. |
| `apps/web/src/components` | Landing sections, branding, theme control and API-fed language picker. |
| `apps/web/src/features/practice` | Text practice, feedback, optional English audio and native sentence meaning. |
| `apps/web/src/lib` | Typed backend HTTP client and safe error handling. |
| `apps/api` | Python and FastAPI backend. |
| `apps/api/app/core` | Backend settings, immutable ten-language provider mappings and input screening. |
| `apps/api/app/routes` | Language metadata, tutor, transcription, speech and sentence-meaning endpoints. |
| `apps/api/app/schemas` | Pydantic request/response contracts. |
| `apps/api/app/services` | Backend-only Saaras, Sarvam 105B, Bulbul and Mayura HTTP calls. |
| `apps/api/app/prompts` | Reserved directory; current small tutor instructions live with the service. |
| `apps/api/tests` | Offline provider-contract, multilingual, reliability and privacy tests. |
| `apps/api/scripts` | Opt-in live verification with synthetic input; never runs during offline tests. |
| `docs` | Architecture notes and decisions. |

Empty directories contain `.gitkeep` files or Python package markers so Git
can preserve the approved structure. Feature files are deferred until needed.

## Current boundary

The frontend exposes `/` and `/practice`. The backend exposes `GET /health`,
`GET /api/languages`, `POST /api/tutor`, `POST /api/transcriptions`,
`POST /api/speech` and `POST /api/translations`, plus FastAPI documentation.
CORS permits GET and POST from configured local frontend origins.

The transcription route validates an uploaded audio file and calls only Saaras.
The key stays in backend configuration as a masked secret. The service uses
HTTPX with connection and total timeouts and returns only validated response
fields. See [the integration guide](speech-to-text.md) for testing and limits.
The tutor sends English learner data plus the selected language to Sarvam 105B.
Its internal input assessment can reject nonsense without invented feedback.
Structured/native-script/consistency checks run before results reach the UI.
One quality repair and a single connection-establishment retry share the tutor's
total deadline. HTTP failures and read timeouts are not silently replayed.

Optional learning tools run on user action: Bulbul returns WAV bytes for browser
audio controls; Mayura returns a native-script sentence meaning. Their failures
do not erase working tutor feedback. Neither tool retries paid requests
automatically. Audio stays in memory, is not server-cached, and its browser object
URL is released when the result is discarded. Translation supports English to
the selected language, not a general reverse-translation interface.

The public language metadata describes provider capability coverage, which is
distinct from implemented UI features and measured live success. Provider codes
are never inferred from the app ID: Odia is `or`, but Mayura expects `od-IN`.
English correction, optional phrasing, and the English tutor reply stay English;
the selected language applies to explanations and native sentence meaning.

There are no database connections, browser recording flows or authentication.

## Learning workflow

English text -> FastAPI validation -> Sarvam 105B -> validated correction and
native explanation. Corrected English -> optional Bulbul audio or Mayura meaning.
The existing audio upload -> Saaras transcription step remains backend-only.
Browser recording and connecting its transcript into the workspace are future work.

Provider credentials belong only on the backend. Keep recordings in memory
initially and add persistence only when required. Supabase is deferred.

Browser audio controls and fetch handle playback and HTTP requests. HTTPX,
python-multipart and Pydantic support the backend. No shared package, workspace orchestration
framework, queue, or additional service is needed.

## Dependency management

Frontend dependencies are declared in `apps/web/package.json`; npm records the
resolved tree in `package-lock.json`. Use `npm ci` to reproduce it.

Backend direct dependencies are declared in `apps/api/pyproject.toml`.
`requirements.lock` records exact third-party versions from the verified Python
environment. Use it as a constraint when installing the project. Regenerate it
with `python -m pip freeze --exclude talvy-api` after intentional dependency changes.
The initial lock is verified on Windows with Python 3.13; revalidate it when
changing Python versions or deployment platforms.
