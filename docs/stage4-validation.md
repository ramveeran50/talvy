# Stage 4 — Integration and quality validation

## Verdict

Validation is complete against the latest Language Signal working tree. The
frontend/backend integration passes, including real browser feedback in all ten
languages. Tutor quality is **not an unconditional pass**: a live spelling
explanation taught an unrelated rule, one Gujarati summary was uninformative,
and real provider requests intermittently timed out.

The engineering foundation can support a voice prototype, but Stage 5 sign-off
is withheld pending resolution or explicit acceptance of these quality and
reliability issues. No Stage 5 implementation was started.

## Scope and changes

This run changed only `docs/stage4-validation.md`. Existing application files,
themes, styles, language picker, responsive layouts, API contracts, dependencies,
and architecture were left unchanged. A file-hash snapshot confirmed that no
baseline files were modified. No new integration bug was reproduced that
justified an application-code change.

Earlier fixes already present in the baseline were revalidated, not implemented
again: private-value redaction in 422 errors, the synchronous duplicate-submit
guard, cancellation/stale-response protection, and rejection of explanations
that are only an exact language name.

No dependencies were installed. Nothing was committed, pushed, or deployed.

## Live versus mocked language coverage

Every row below includes actual local HTTP requests to `/api/tutor` backed by
real Sarvam requests. The same languages were also exercised through the actual
custom picker, frontend API client, backend, and rendered browser results.

| Explanation language | Registry ID | Live correct sentence | Live grammar error | Live browser result | Mocked regression coverage |
| --- | --- | --- | --- | --- | --- |
| Tamil | ta | 200 | 200 | Success | Pass |
| Hindi | hi | 200 | 200 | Success after one 504/retry | Pass |
| Telugu | te | 200 | 200 | Success; one slow browser response | Pass |
| Kannada | kn | 200 | 200 | Success | Pass |
| Malayalam | ml | 200 | 200 | Success | Pass |
| Bengali | bn | 200 | 200 | Success | Pass |
| Marathi | mr | 200 | 200 | Success | Pass |
| Gujarati | gu | 200 | 200; weak summary | Success | Pass |
| Punjabi | pa | 200 | 200 | Success | Pass |
| Odia | or | 200 | 200 | Success | Pass |

The shared correct input was `I enjoy learning English.` All ten API results
kept it unchanged, returned `is_correct=true`, and had an empty mistakes list.
The shared incorrect input was `Yesterday I go to the market.` All ten API
results returned `Yesterday I went to the market.` with the actual tense change.

Successful API responses preserved the requested language ID and original text.
Main and per-mistake explanations contained the expected native script. All
three English fields were inspected and remained English in these samples.
No silent Tamil/English substitution was observed. The browser confirmed the
selected label, rendered native `lang` attribute, corrected English, original
text disclosure, optional expression, and tutor reply.

Script presence is a limited check, not proof of fluency or teaching accuracy.
Hindi and Marathi share Devanagari. These samples were reviewed for obvious
language/meaning errors; there was no independent panel of fluent reviewers for
all ten languages. No false rejection of a valid native-script response was
observed in the successful samples. Runtime diagnostics also showed the model
sometimes initially omitted native-script explanations; the existing bounded
repair was used rather than accepting those invalid responses.

## Tutor quality samples

| Case | Language | Actual result | Quality assessment |
| --- | --- | --- | --- |
| Correct English | All ten | Unchanged, no mistakes | Pass for the tested sentence |
| Past-tense error | All ten | go → went | Correction pass; Gujarati summary caveat below |
| Spelling: `I recieved your mesage yesterday.` | Tamil | `I received your message yesterday.` after retry | Correct spelling; **incorrect per-mistake teaching rule** |
| Article: `She is teacher.` | Hindi | `She is a teacher.` after retry | Pass for this example |
| Preposition: `I am interested learning English.` | Marathi | `I am interested in learning English.` | Pass for this example |
| Repeated article: `She is a a teacher.` | Telugu | `She is a teacher.` with a a → a | Pass for this example |
| Conversation: `Sounds good! I'll see you tomorrow.` | Punjabi | 504 on initial request and individual retry | Inconclusive teaching quality; safe timeout behavior |
| Conversation: `That sounds great! See you tomorrow.` | Hindi | Unchanged, correct, no mistakes | Pass; conversational ellipsis was accepted |
| Empty/whitespace/invalid shape or language | Multiple IDs | 422 | Rejected safely |

### Open provider-quality issues

1. **Incorrect explanation despite a correct correction.** The Tamil spelling
   result changed `recieved` to `received`, but explained a rule about changing
   consonant + y to i before adding ed. That rule does not apply to this change.
   Native-script and schema validation cannot establish that a teaching rule is
   relevant or true. This is a failed teaching-quality case, not a successful
   result simply because the endpoint returned 200.
2. **Uninformative summary.** A Gujarati grammar response used `ગુજરાતીમાં`
   ("in Gujarati") as the main explanation. Its per-mistake explanation did
   describe the tense change. The existing exact-language-name guard does not
   recognize every inflected label; arbitrary length filters or per-language
   suffix lists would risk rejecting valid explanations and were not added.
3. **Meaning strength in an optional rewrite.** One Kannada correct-sentence
   result offered `I love learning English.` for `I enjoy learning English.`
   The corrected sentence stayed unchanged, but the optional rewrite strengthened
   the feeling. Meaning preservation still needs semantic review.
4. Some explanations mix English grammar terminology with the native language
   or use awkward phrasing. Script correctness alone is not beginner-friendly
   teaching certification.

No replacement feedback, sentence-specific fallback, additional model, or
language-specific teaching heuristic was introduced to conceal these issues.

## Reliability and integration evidence

The initial API-only valid-input matrix contained 25 requests: 22 returned 200
and three returned safe 504 errors. The spelling, article, and Punjabi
conversational samples were retried individually: spelling and article succeeded;
the Punjabi conversational sample timed out again. A separate Hindi
conversational sample succeeded. This is a small diagnostic sample, not an SLA
or statistically representative availability benchmark.

Timeouts included a response at about the configured 45-second total deadline
and shorter failures compatible with the bounded connection timeout. Backend
diagnostics reported `tutor_timeout`. The application did not invent feedback
or automatically retry HTTP/network failures.

Browser validation included:

- All ten selections produced successful live feedback. A Hindi timeout was
  observed before a successful manual retry. Input and language selection were
  preserved on failure, and the UI safely re-enabled its controls.
- A real submit/cancel sequence returned to idle, preserved text/language, and
  removed feedback. A subsequent Tamil grammar request displayed the correct
  new result. Deterministic mocked tests additionally exercise an older cancelled
  response arriving while a newer request remains in flight.
- Corrected English, real mistakes, main explanation, original text disclosure,
  optional natural English, and tutor reply rendered through the existing API
  client. A correct sentence showed the existing no-changes status.
- Existing automated tests cover loading, disabled controls, blank input,
  retry, client deadlines, provider failures, rapid duplicate submissions,
  and stale-response rejection. No duplicate tutor submission was reproduced
  after the existing synchronous in-flight guard.
- CORS worked for real browser-to-local-backend requests. Registry metadata and
  tutor response fields matched the client contracts.

Cancelling the browser request does not guarantee the provider request or its
charge stops. There is no automatic conversational retry loop in the app.

## Security checks

- A scan compared the configured backend key against 43 frontend source, public,
  environment, and built files. No matching key was found; its value was never
  printed. The browser sends text/language to FastAPI, not provider credentials.
- `.env`, virtual environments, and node_modules matched `.gitignore`; no real
  environment/secret/generated paths were tracked. `.env.example` remains the
  intentional exception.
- Eight live invalid requests covered empty text, whitespace, non-string text,
  unsupported ID, provider language code used as an ID, oversized input, control
  characters, and an unexpected credential-like field. All returned 422 without
  rejected values or validation `input` fields. Synthetic private markers were
  not reflected. Mocked tests confirm invalid requests never invoke the provider.
- Actual server diagnostics were inspected for the synthetic learner inputs and
  response-body fields; none were observed. Application-owned validation codes,
  safe field paths, status, operation ID, and attempt metadata were present.
- Automated tests verify that provider error bodies, credential markers, learner
  text, arbitrary schema field names, and raw exception messages do not appear
  in tutor diagnostics. Errors shown by the client are fixed safe messages.

This is not a penetration test. Authentication and application-level spend/rate
controls remain outside the current implementation; the service remains suited
to a controlled local demonstration rather than unrestricted public use.

## Regression and visual checks

| Check | Result |
| --- | --- |
| Backend unittest discovery | **43 passed** |
| Frontend Vitest | **39 passed**, four test files |
| TypeScript | Passed via `tsc --noEmit` in the build |
| Vite production build | Passed |
| Python dependency check | No broken requirements |
| JavaScript top-level dependency check | Passed |
| Git whitespace check | Passed |
| Existing application/style files modified | None |

Backend tests cover registry/provider code mappings, existing Saaras behavior,
tutor contracts, all ten IDs, errors, privacy, total deadline, malformed/refused
responses, and bounded repair. Provider faults/rate limits in these regression
tests are mocked. No new live Saaras/audio claim is made by this text-tutor run.

The latest workspace was inspected at desktop 1440px and mobile 391px/320px
reported CSS widths, in its existing light/dark themes. All ten native-script
feedback paths rendered through the browser. Tamil feedback computed to 17px
with 34px line height. At the 320px viewport, client and scroll width were both
304px, with no horizontal overflow. The landing page and mobile navigation were
also checked without modifying styling. Viewport overrides were reset and the
isolated QA tab was closed.

Web-font downloads and rendering across other operating systems are not
certified. Existing Google-hosted fonts retain system fallbacks. Mocked tests
verify language tags/fields, not glyph shaping or fluent-language teaching.

## Re-running the automated checks

From `apps/api`:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -q
.\.venv\Scripts\python.exe -m pip check
```

From `apps/web`:

```powershell
npm.cmd test
npm.cmd run build
npm.cmd ls --depth=0
```

Live checks use the configured backend key and provider credits. Their results
are intentionally reported separately from deterministic mocked test results.
