# Test Saaras speech-to-text

The backend now accepts a short audio file at **POST `/api/transcriptions`**.
It sends the file to the official Sarvam API and returns only the transcript,
language code, and request ID. The frontend is unchanged.

## 1. Install backend dependencies

From `apps/api`, using PowerShell:

```powershell
.\.venv\Scripts\python.exe -m pip install -c requirements.lock .
```

The additional packages are `httpx` (asynchronous HTTP requests),
`python-multipart` (file uploads), and a direct declaration of `pydantic`
(response validation, already present through FastAPI).
There is no Sarvam SDK or other Sarvam product integration.

## 2. Configure the backend key

On first setup only, copy `apps/api/.env.example` to `apps/api/.env`.
If `.env` already exists, edit it rather than replacing it. Add:

```dotenv
SARVAM_API_KEY=your_key_here
TALVY_SARVAM_STT_TIMEOUT_SECONDS=45
```

Replace `your_key_here` locally with a key from the Sarvam dashboard.
Do not paste a real key into documentation, terminal commands, screenshots,
frontend variables, or source files. The backend `.env` is ignored by Git.
Environment variables supplied by the hosting platform override `.env` values.

The key is loaded using an exact `SARVAM_API_KEY` alias (no `TALVY_` prefix),
stored as a masked `SecretStr`, and sent only in the outgoing
`api-subscription-key` header. Settings are loaded at process startup, so
restart the backend after editing `.env`.

## 3. Start the backend

From `apps/api`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Check <http://127.0.0.1:8000/health>, then open
<http://127.0.0.1:8000/docs>.

## 4. Try a real recording

Record yourself saying **"Hello, my name is Ram. I am learning English."**
Save a playable clip of about 3–10 seconds. Accepted extensions are `.wav`,
`.mp3`, `.m4a`, `.webm`, `.ogg`, `.flac`, and `.aac`.
The file must be no larger than 10 MiB (10,485,760 bytes) and no longer than
30 seconds. A mono, 16 kHz, 16-bit PCM WAV file is a good starting choice.

In the API docs, expand `POST /api/transcriptions`, select **Try it out**,
choose the recording under `file`, and select **Execute**. The key stays on
the backend; you do not enter it into the API docs form.

Alternatively, from a second PowerShell terminal:

```powershell
curl.exe --fail-with-body -X POST "http://127.0.0.1:8000/api/transcriptions" -F "file=@C:\path\short.wav;type=audio/wav"
```

On macOS or Linux use `curl` and your local file path. Let curl set the overall
multipart Content-Type and boundary automatically; do not set that header yourself.

Example response shape (illustrative, not proof of a live provider call):

```json
{
  "transcript": "Hello, my name is Ram. I am learning English.",
  "language_code": "en-IN",
  "request_id": "provider-request-id"
}
```

Language detection is automatic. `language_code` and `request_id` can be null
when omitted by the provider. A valid empty transcript can mean no speech was
recognized. A real test sends audio to Sarvam and can consume account credits.

## 5. Run offline integration tests

From `apps/api`:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -m pip check
```

The tests exercise FastAPI file uploads and the Saaras HTTP service with
`httpx.MockTransport`. They generate a silent WAV in memory and replace the
provider response. No key, audio download, network access, or billable call
is required. These tests verify the request contract and error handling;
they do not prove recognition quality or live account access.

Coverage includes a successful transcript, correct authentication and multipart
fields, invalid/empty/truncated/oversized/long WAV uploads, missing files and
credentials, timeouts, network failures, provider error statuses, malformed
responses, response filtering, total-deadline cancellation, backend `.env`
loading, and POST CORS configuration.

## Errors and limits

Errors use FastAPI's JSON `detail` field (missing-file validation uses a list).

| Status | Meaning / action |
| --- | --- |
| 400 | Empty or invalid audio, WAV longer than 30 seconds, or audio rejected by Sarvam. Try a short playable recording. |
| 413 | File exceeds TALVY's 10 MiB limit, or Sarvam rejected its size. |
| 415 | Unsupported extension or a non-audio content type. |
| 422 | Required multipart `file` is missing. |
| 502 | Provider authentication/network/service/response error. Check the backend key or retry later. |
| 503 | Backend key missing, or Sarvam returned a rate-limit/account-limit response. |
| 504 | Provider request exceeded its deadline. Try a shorter recording. |

WAV integrity and duration are checked locally using Python's standard library.
Compressed file integrity and duration are checked by Sarvam, so those failures
can consume a provider request. Extensions and content types alone cannot prove
that compressed bytes are genuine audio.

The file read is bounded, but validation runs after the framework parses the
multipart request. FastAPI may spool uploads to temporary disk storage; files
are closed after each request and are not permanently retained. This is not a
network ingress limit: before public deployment, add a reverse-proxy request-size
limit and application authentication/rate limits to control uploads and API spend.

The outgoing HTTP request has a 5-second maximum connection timeout and a
configurable total deadline (45 seconds by default). There are no automatic
retries or redirects. Raw provider responses, exception text, audio, and
credentials are not logged or echoed in errors. Do not enable HTTP wire/debug
logging that dumps headers or bodies containing credentials or recordings.

## Official API references

- [Sarvam REST speech-to-text guide](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api)
- [Speech-to-text API reference](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe)

This integration uses `POST https://api.sarvam.ai/speech-to-text`,
`model=saaras:v4`, `mode=transcribe`, and the `api-subscription-key` header.
The REST API accepts recordings of up to 30 seconds.
