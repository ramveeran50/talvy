# Targeted tutor quality and input validation

This follow-up preserves the Language Signal UI, themes, custom picker, language
registry, and public eight-field tutor success response. No dependencies were
installed, and nothing was committed, pushed, or deployed.

## Fixes

- **Tamil:** The provider had attached an unrelated suffix rule to spelling
  corrections. Instructions now require explanations of the actual edit.
  Validation rejects the documented unrelated `-y`/`-i`/`-ed` rule and invented
  quoted English examples. Letter fragments such as `ie` and `ei` remain valid
  spelling evidence. Invalid teaching triggers the existing single repair;
  exhausted repair remains an honest 502, never replacement feedback.
- **Gujarati:** An incorrect sentence's main summary must refer to an English
  word that actually changed. This catches the observed language-label-only
  summary while retaining Gujarati and its script. This rule applies uniformly
  across explanation languages.
- **Punjabi:** Previous timeout logs did not identify the phase, so the historical
  cause remains unconfirmed. The 45-second total deadline is unchanged. Logs now
  identify timeout phase and elapsed time. At most one connection-establishment
  retry is allowed across the operation; read timeouts, HTTP failures and rate
  limits are not replayed. The live timeout did not recur in the limited sample.

## Input handling

Conservative local validation blocks obvious junk before any provider call:
empty input, repeated characters, numbers/symbols alone, long keyboard walks and
repeated consonant patterns. Meaningful native-script input receives a clear
English-practice instruction instead of being called random. No dictionary,
minimum word length, or grammar-correctness threshold is used.

Unknown word-like strings cannot reliably be distinguished from names locally.
They are assessed in the existing provider turn using an internal
`input_status`/nullable `feedback` envelope. Rejected input cannot contain fake
corrections or tutor replies. For example, `fgheduhed` was rejected live after
provider assessment; it was **not** rejected without a provider request.

422 errors use stable codes and application-owned English/localized copy. The
requested Tamil nonsense guidance is included exactly. Copy exists for all ten
selected languages, separately from the unchanged registry. The frontend only
accepts known error codes and matching-language localized guidance. It retains
input, supports editing/retry, and ignores cancelled late responses.

## Verification

| Check | Result |
| --- | --- |
| Backend unittest discovery | 54 tests passed |
| Frontend Vitest | 47 tests passed across four files |
| TypeScript | `tsc --noEmit` passed |
| Production build | Vite build passed |
| Dependency checks | `pip check` and `npm ls --depth=0` passed |
| Scope | Existing style, logo, theme, picker, registry and dependency files unchanged |

Mocked regressions cover the three documented quality/reliability issues,
bounded repair, safe logging, connection retry and non-replayed read timeout,
all ten localized native-input paths, clear junk without provider calls,
semantic rejection, short words/names/abbreviations, valid and incorrect English,
inconsistent rejection envelopes, UI input retention, editing/retry and cancelled
late errors. These tests do not certify live quality across ten languages.

Limited live checks used synthetic, non-personal text against the real local
`/api/tutor` endpoint and configured Sarvam credentials:

| Case | Result |
| --- | --- |
| Tamil spelling, final implementation | 200, about 2.17s; corrected `recieved`/`mesage` to `received`/`message`, with a correction-specific Tamil summary |
| Gujarati past tense | 200, about 1.96s; `go` to `went`, useful Gujarati summary referencing that edit |
| Punjabi correct conversation | 200, about 1.08s; unchanged English, no mistakes, Gurmukhi explanation |
| Word-like randomness, Tamil selected | 422, about 0.79s; semantic rejection, no feedback fields |
| Short valid greeting, Tamil selected | 200, about 0.89s; unchanged `Hi`, no mistakes |
| Six obvious invalid/native-input cases | 422 from local screening |
| Browser edit/retry, Tamil selected | Invalid keyboard input showed exact English/Tamil guidance; editing and retrying returned `He went to school yesterday.` with Tamil explanation |

During development an overly strict quoted-word guard rejected legitimate
letter-level spelling explanations with 502. It was narrowed to allow evidence
fragments, covered by a regression, and the final Tamil live request passed.
The initial Tamil sample also exposed an invented quoted word; the final guard
and prompt address that observed failure. These intermediate failures are not
counted as passing live checks.

## Exact files changed for this follow-up

- `apps/api/app/core/practice_input.py` (new): conservative checks and localized errors.
- `apps/api/app/schemas/tutor.py`: request screening and internal assessment model.
- `apps/api/app/main.py`: privacy-safe structured request-validation errors.
- `apps/api/app/routes/tutor.py`: semantic input-error mapping.
- `apps/api/app/services/tutor.py`: assessment, teaching checks and timeout diagnostics/retry.
- `apps/api/tests/test_practice_input.py` (new): input and false-positive regressions.
- `apps/api/tests/test_tutor.py`: Tamil, Gujarati, Punjabi and protocol regressions.
- `apps/api/tests/test_validation_privacy.py`: structured-error privacy expectations.
- `apps/web/src/lib/api.ts`: safe structured input-error handling.
- `apps/web/src/lib/api.test.ts`: error-code and localization regressions.
- `apps/web/src/features/practice/PracticePage.tsx`: localized error copy using existing styles.
- `apps/web/src/features/practice/PracticePage.test.tsx`: retention, retry and cancellation regressions.
- `docs/text-tutor.md`: updated protocol and operational instructions.
- `docs/input-validation-and-quality.md` (new): this report.

## Remaining limitations

- Arbitrary nonsense detection is probabilistic when local patterns are
  inconclusive. Rare names may need sentence context; the model can still err.
- Targeted teaching checks cannot guarantee every grammar explanation. The
  final Tamil response named the correct edits but included awkward phrasing;
  fluent native review is still needed for teaching quality.
- One successful Punjabi request does not resolve an intermittent provider
  latency problem. New phase diagnostics are available for recurrence.
- Live checks covered the affected languages only. Ten-language coverage in
  this follow-up is mocked/local validation, not ten-language live certification.
- Cancelling the browser request does not guarantee an upstream paid request
  stops. No new automatic read-timeout retry or fabricated fallback was added.
