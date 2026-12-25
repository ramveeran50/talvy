# TALVY architecture

TALVY uses one repository with two independently runnable applications.

| Folder | Purpose |
| --- | --- |
| `apps/web` | React, Vite, TypeScript, and Tailwind frontend. |
| `apps/web/public` | Static assets such as a future logo. |
| `apps/web/src/components` | Future reusable interface elements. |
| `apps/web/src/features/practice` | Future speaking practice interface and recording logic. |
| `apps/web/src/lib` | Future shared helpers such as the backend HTTP client. |
| `apps/api` | Python and FastAPI backend. |
| `apps/api/app/core` | Environment settings and configuration. |
| `apps/api/app/routes` | Transcription upload endpoint. The small health endpoint lives in `main.py`. |
| `apps/api/app/schemas` | Validated transcription response. |
| `apps/api/app/services` | Backend-only Saaras HTTP integration and safe error mapping. |
| `apps/api/app/prompts` | Future tutor instructions. |
| `apps/api/tests` | Offline transcription integration tests. |
| `docs` | Architecture notes and decisions. |

Empty directories contain `.gitkeep` files or Python package markers so Git
can preserve the approved structure. Feature files are deferred until needed.

## Current boundary

The frontend renders a static foundation message. The backend exposes
`GET /health` and `POST /api/transcriptions`, plus FastAPI's generated API
documentation. CORS permits GET and POST from configured local frontend origins.

The transcription route validates an uploaded audio file and calls only Saaras.
The key stays in backend configuration as a masked secret. The service uses
HTTPX with connection and total timeouts and returns only validated response
fields. See [the integration guide](speech-to-text.md) for testing and limits.
There are no database connections, frontend recording flows, tutor calls,
text-to-speech calls, or authentication flows. The placeholder page does not
call the backend.

## Future flow (not implemented)

The backend upload -> Saaras transcription step is implemented. Future work:
browser recording -> FastAPI -> Saaras -> Sarvam 105B feedback in simple Tamil
-> Bulbul corrected-sentence audio -> browser playback.

Provider credentials belong only on the backend. Keep recordings in memory
initially and add persistence only when required. Supabase is deferred.

Use browser APIs for recording, playback, and HTTP requests when those features
are implemented. HTTPX, python-multipart, and a direct Pydantic declaration now
support backend transcription. No shared package, workspace orchestration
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
