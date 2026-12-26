# Multilingual English text tutor (Stage 2)

Open <http://127.0.0.1:5173/practice> with the frontend and backend running.
The landing page's **Practise English** link opens this workspace. The logo,
marketing illustrations, and prewritten product preview are unchanged.

## Setup

From `apps/api`, use the existing virtual environment and install dependencies
as described in the root README. Put `SARVAM_API_KEY` in **apps/api/.env only**.
The existing Sarvam key is shared by the backend integrations. Never put it in
`VITE_*` variables, frontend code, screenshots, or terminal commands.

Optional setting:

```dotenv
TALVY_SARVAM_TUTOR_TIMEOUT_SECONDS=45
```

Restart the backend after changing `.env`. Run from `apps/api`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In another terminal, from `apps/web`:

```powershell
npm.cmd ci
npm.cmd run dev
```

`VITE_API_BASE_URL` defaults to `http://127.0.0.1:8000`. If you change the frontend
origin, update the backend CORS configuration. Hosting `/practice` requires the
frontend host to rewrite unknown application paths to `index.html`.

## API contract

`GET /api/languages` remains the source of selectable language IDs and native names.
`POST /api/tutor` accepts:

```json
{"text": "Your own English sentence.", "explanation_language": "ta"}
```

`text` must be a nonblank string of at most 2,000 characters. The language ID
must be one of the Stage 1 registry IDs. Unexpected request fields are rejected.

The successful public response contains exactly these fields:

| Field | Meaning |
| --- | --- |
| `original_text` | Exact submitted text. |
| `corrected_english` | A minimal correction preserving the intended meaning. |
| `is_correct` | Whether the original needs no grammar correction. |
| `mistakes` | Objects with `original`, `corrected`, and a native-language `explanation`. |
| `explanation` | A simple explanation in the selected native language. |
| `explanation_language` | The requested registry ID. |
| `natural_english` | An optional stylistic alternative, separate from correctness. |
| `tutor_reply_english` | A short encouraging English response, without conversation memory. |

For `is_correct=true`, `mistakes` must be empty and `corrected_english` must
exactly equal `original_text`. Inconsistent responses, mismatched language IDs,
invented mistake excerpts, blank fields, and explanations without any selected
script characters are rejected. Hindi and Marathi share Devanagari; script
checks do not prove language accuracy or explanation quality.

## Verified provider protocol

The service uses `POST https://api.sarvam.ai/v2/chat/completions` with the backend
`api-subscription-key` header and documented fields: `model="sarvam-105b"`,
`messages`, `temperature=0.2`, `max_tokens=2048`, `reasoning_effort=null`, and
`response_format` containing a strict JSON Schema generated from Pydantic.

The provider envelope is parsed at `choices[0].message.content` (a JSON string).
Only a completed `finish_reason="stop"` reply is accepted. Provider reasoning,
usage, headers, and raw error bodies are not exposed to the frontend.

Internally, the provider JSON contains `input_status` and nullable `feedback`.
The statuses are `english`, `unintelligible`, `non_english`, and `needs_context`.
Only `english` may contain feedback; every other status must have `feedback=null`.
The service unwraps valid English feedback into the unchanged public success
contract above. Rejected input produces an application-owned 422 error instead
of invented correction fields.

Both explanation fields now carry language-specific schema descriptions. The
bounded repair request receives safe validation codes and exact field paths,
the selected language/script, and the original learner input. A successful HTTP
response alone is not accepted as valid feedback. Semantic validation still runs
after each attempt; a second invalid result remains a 502.

### Safe tutor diagnostics

The standard Python logger `talvy.tutor` emits validation and provider failures
at WARNING, repair exhaustion at ERROR, and successful attempts at INFO. Events
include a server-generated operation ID, attempt number, provider HTTP status,
an allowlisted finish reason, and safe validation codes/schema paths. Enable
INFO for this logger in your server logging configuration to see successes too.

Example diagnostic (no content):

```text
event=tutor_validation_failed operation=<id> attempt=1 provider_status=200 finish_reason=stop issues=[{"code":"native_script_missing","path":"mistakes.0.explanation"}] repair_remaining=True
```

This distinguishes successful HTTP responses with wrong-script explanations from
authentication failures, rate limits, network errors, malformed JSON, and timeout
failures. Arbitrary extra-field names are masked as `?`. No learner text,
provider response bodies, authentication headers, exception messages/tracebacks,
or validation input values are logged. An operation ID is shared across both
attempts so a repair can be traced without storing the submitted text. Timeout
events additionally identify connect/read/write/pool/total phase and elapsed
milliseconds. Connection-retry events record only the failure category and time.

### Input screening and teaching quality

Before calling Sarvam, the backend rejects blank input, character-only
repetitions, numbers/symbols without letters, long keyboard walks, and repeated
consonant patterns. Native-script input receives English-practice guidance,
not a nonsense classification. Unknown vocabulary, names, abbreviations, short
words, and incorrect grammar are allowed through this conservative local check.
Ambiguous word-like randomness needs semantic assessment in the existing tutor
request; it cannot safely be detected with a word blacklist or minimum length.

Structured 422 details retain `loc`, `msg`, and `type`, and add an error `code`.
Input-specific errors also include `localized_message` and the selected
`explanation_language` when it is valid. Codes are `empty_input`,
`repeated_input`, `numbers_or_symbols_only`, `unintelligible_input`,
`english_input_required`, and `context_needed`; other request errors use
`invalid_request`. Error copy is application-owned and does not echo learner text.
The workspace preserves input and renders localized guidance only when the
returned language matches the requested one.

Teaching checks require an incorrect sentence's summary to reference an actual
changed English word, reject the documented unrelated `-y`/`-i`/`-ed` rule, and
check quoted English examples against original/corrected words or their letter
fragments. Actual article edits may compare `a`/`an`/`the`; recognised grammar
labels such as `third person singular` are also allowed. Corrected mistake
excerpts must occur in the corrected sentence, English fields need English text,
and optional phrasing cannot introduce an unsupported `already` timing claim.
One repair remains available. These targeted checks do not prove
native-language fluency or the semantic correctness of every explanation.

Official references checked before implementation:

- [Chat Completion V2 API reference](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2)
- [Structured output and response format](https://docs.sarvam.ai/api/token-factory/chat-completions)

## Tests and checks

From `apps/api`:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -m pip check
```

From `apps/web`:

```powershell
npm.cmd run build
npm.cmd test
```

Backend tests mock the official HTTP response using HTTPX MockTransport and
exercise all ten IDs, correct sentences, corrections, validation, prompt/data
separation, provider errors, malformed JSON, partial generation, and timeouts.
Frontend tests mock the backend API and exercise all ten selectors, rendering,
loading, empty/error states, retries, cancellation, and response consistency.
These are offline tests; passing them is not evidence of a successful live
provider call or native-language teaching quality.

For a live check, configure the backend key locally, submit your own English
sentence in the workspace, and inspect the returned feedback. A live request
uses Sarvam credits. Without a key the endpoint returns 503; it never substitutes
prewritten feedback. Grammar accuracy, meaning preservation, and naturalness
still require real examples and fluent reviewers across all ten languages.

## Errors and scope

- 422: invalid text, unsupported language ID, or unexpected request fields.
- 429: provider rate limit; retry manually after waiting.
- 502: provider authentication/network/service failure or invalid feedback.
- 503: backend key is missing.
- 504: total provider deadline exceeded.

Requests have a bounded connection/total timeout and no redirects. One repair
request is allowed when a successful provider response fails feedback validation;
both attempts share the total deadline. A connection-establishment failure may
be retried once across the whole operation, with a five-second connection cap
and the same total deadline. Read/write/pool timeouts, provider HTTP errors and
rate limits are not automatically replayed. Repair can incur a second provider charge.
The frontend has its own 60-second deadline, preserves typed text
after errors, and prevents a cancelled response from becoming a displayed result.
Cancelling the browser request does not guarantee an upstream paid request stops.

The tutor contract itself remains text only. Optional Bulbul English playback
and Mayura sentence meaning are now separate user-triggered learning tools; see
[the hackathon report](hackathon-validation.md). There is no browser recording,
authentication, conversation memory, saved history, or application rate limiter;
use a controlled local demo until access and spend protection are implemented.
Texts are sent to Sarvam for processing, but TALVY does not persist them.

The practice stylesheet loads script-specific Noto fonts from Google Fonts, with
system fallbacks. Font loading requires network access; test offline rendering
on the target demonstration device. The landing page theme and logo are unchanged.
