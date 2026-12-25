# TALVY

TALVY is a planned voice-based English learning platform for Indian learners.
Learners will practice speaking and receive corrections with simple Tamil explanations.

**Current scope:** a React placeholder page, a running FastAPI server, and a
backend Saaras speech-to-text endpoint. Frontend recording, AI tutoring,
speech playback, and a database are not implemented.

See [the speech-to-text guide](docs/speech-to-text.md) to configure the backend
Sarvam key, transcribe a short recording, and run offline integration tests.

## What you need

- Node.js 24 LTS with npm (Node 22.12+ is also supported).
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
No API key is required for the health check or offline tests. Transcription
requires `SARVAM_API_KEY` in `apps/api/.env`; follow the guide linked above.

Start the backend from `apps/api`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Health check: <http://127.0.0.1:8000/health> returns `{"status":"ok"}`.
- Interactive API documentation: <http://127.0.0.1:8000/docs>.
- Transcription: `POST /api/transcriptions` with a multipart audio `file`.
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
example only on first setup. Open <http://127.0.0.1:5173> to see the TALVY
foundation message. Changes to React files update the page during development.

`VITE_API_BASE_URL` documents the future backend address. The placeholder page
does not make API requests yet. Restart Vite after changing `.env` values.

## 3. Check the foundation

From `apps/web`:

```powershell
npm.cmd run typecheck
npm.cmd run build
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

Saaras transcription is implemented only on the backend. Practice UI, tutoring,
text-to-speech, Supabase, and database models remain future work.
