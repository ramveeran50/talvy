# Hackathon audit and verification

## Audit findings

The existing repository was audited before implementation. It already had a
React landing page and `/practice`, FastAPI tutor/transcription/language routes,
an immutable ten-language registry, safe request validation, native script fonts,
shared light/dark styling, and offline tests. It had no authentication, database,
browser recording, translation service, or speech playback UI.

The README introduction described only Tamil and planned voice practice. The
architecture guide still described a static foundation. These contradicted the
working multilingual text tutor. The landing sample is deliberately Tamil-only
and explicitly prewritten; it should not be mistaken for the language inventory.
The backend picker metadata and provider-specific mappings were already correct,
including Odia `or` versus Mayura `od-IN`; the registry was not changed.

Bulbul and Mayura existed only as provider capability metadata, not integrated
features. No fake product calls, scores, public URL or demo video were added.
The exact external leaderboard attribution algorithm is unknown; documentation
gaps are findings, not a proven explanation for the reported 18/50 score.

## Implementation

- Added optional **Bulbul English audio** for the actual corrected sentence.
  The backend uses `bulbul:v4-flash`, the documented `simran_en_customer` voice,
  `en-IN`, and WAV. It validates base64/PCM, combines chunks as audio frames, and
  returns `audio/wav` with `Cache-Control: no-store`. Browser controls play a real
  object URL, which is released when feedback is discarded.
- Added optional **Mayura sentence meaning** using `mayura:v1`, English source,
  the selected registry target code, and native script. This is sentence meaning,
  separate from grammar teaching; it is not a general two-way translator.
- Preserved the public eight-field tutor success contract. English corrections,
  optional natural suggestions, and `tutor_reply_english` deliberately remain
  English. Native grammar explanations and optional meanings use the selected
  Indian language. Returning an English practice reply is not a fallback.
- Rejects native-only English output fields and corrected mistake excerpts that
  do not appear in the corrected sentence. These trigger the existing bounded
  quality repair rather than accepting inconsistent feedback.
- Fixed an over-strict teaching guard: an actual article edit can compare `a`,
  `an` and `the`, even if an alternative article is absent from the sentence.
  Invented quoted replacement words remain rejected; the Tamil spelling
  regressions remain in the suite.
- Allowed recognised quoted English grammar labels such as `third person
  singular`. These are valid teaching terminology, not invented replacement
  words; the earlier blanket quote rule could reject them.
- Clarified shared instructions about native grammar vocabulary, actual tense
  markers, emotional strength, and not adding unstated details in optional
  phrasing. No language-specific tutor branching or canned corrections were added.
- Added a narrow consistency guard for the observed unsupported `already`
  insertion. It requests repair unless the original includes a timing cue that
  can license the paraphrase. A regression also preserves legitimate timed input.
- Added safe timeouts, manual retries, cancellation, stale-result protection,
  provider-error handling, and provider size limits for the new actions. Existing
  tutor text and valid feedback remain after a learning-tool failure. No new
  automatic paid retries, dependencies, SDKs or architecture layers were added.
- Updated README, setup requirements, workflow/architecture and product evidence.
  Public application and demo video are **Not yet published**, as confirmed by
  the project owner. No deployment, staging, commit or push was performed.

## Language evidence: live versus mocked

The saved [live evidence](evidence/live-validation.json) contains only synthetic
sentences and selected application fields. It retains initial failures and
explicit rechecks instead of replacing them with success. The script's `passed`
flags check HTTP status, language ID, script, expected English change and populated
fields; they are **not** semantic teaching certification.

| Language | ID | Live correct English | Live grammar correction | Live Mayura | Offline routing/rendering |
| --- | --- | --- | --- | --- | --- |
| Tamil | ta | 200 | 200 | 200 | Pass |
| Hindi | hi | 200 | 200 | 200 | Pass |
| Telugu | te | 200 | 200; wording rechecked | 200 | Pass |
| Kannada | kn | 200 | 200; initial explanation issue, rechecked | 200 | Pass |
| Malayalam | ml | 200 | 200 | 200 | Pass |
| Bengali | bn | 200 | 200 | 200 | Pass |
| Marathi | mr | 200 | 200 | 200 | Pass |
| Gujarati | gu | 200 | 200 | 200 | Pass |
| Punjabi | pa | 200 | Initial 502; explicit API recheck and browser 200 | 200 | Pass |
| Odia | or | 200 | 200 | 200 | Pass |

The common correct sentence stayed unchanged with no mistakes. The grammar case
changed `go` to `went`. The selected language ID was preserved; explanations and
translations contained the expected native script. English outputs remained
English in the inspected examples. Hindi and Marathi share Devanagari, so script
checks alone cannot distinguish them. No silent language fallback was observed.

Actual Bulbul output was a valid 1.76-second, 77,660-byte WAV for the synthetic
correct sentence. Uploading that audio to the existing Saaras endpoint returned
`I enjoy learning English.` Browser playback of a separate generated correction
completed at 2.08 seconds with `readyState=4` and no media error. This validates
real product calls, not human pronunciation assessment or native-language STT
across ten languages.

### Teaching quality findings

- The Tamil spelling case corrected both misspellings without the unrelated
  suffix rule. Preposition and present-perfect samples corrected the expected
  English forms. The article sample initially exhausted quoted-example repair
  with 502 and passed an explicit recheck. The reproduced article-comparison
  false rejection now has a regression and a narrowly scoped fix.
- Initial Kannada feedback had correct English but described `go` as a past
  form. After shared tense instructions were clarified, the recorded recheck
  instead explained that `Yesterday` refers to past time and `go` becomes `went`.
- Initial Telugu feedback mixed English grammar terminology; it was rechecked
  after asking for familiar native-language grammar vocabulary.
- An optional present-perfect suggestion added `already`, which the original
  did not state. Prompt clarification alone did not resolve the recheck, so a
  targeted timing guard and regression were added. This is not a general proof
  of semantic equivalence; inspect optional phrasing. A further recheck exhausted
  the quoted-example guard with 502; recognised grammar labels were then allowed.
  The final targeted live request returned 200 with the expected correction and
  no unsupported `already`. All intermediate results remain in the evidence.
- Punjabi's initial 502 was quality repair exhaustion (`summary_missing_change`),
  not a timeout. Subsequent real requests succeeded. Earlier historical provider
  timeout limitations are not claimed solved by this run.

These cases demonstrate useful functionality, not perfect AI teaching or fluency
certification. No fabricated feedback or silent cross-language fallback masks
provider failures. `all_checks_passed=false` in the initial batch is intentionally
retained even though affected cases later succeeded.

## Automated and manual validation

| Check | Result |
| --- | --- |
| Complete backend unittest suite | 68 passed, including original Saaras regressions |
| Complete frontend Vitest suite | 84 passed across five files |
| TypeScript | Passed via `tsc --noEmit` |
| Production build | Vite build passed |
| Python dependency compatibility | No broken requirements |
| New dependencies / manifest changes | None |

Offline tests exercise all ten IDs through corrections and rendering, six
beginner/intermediate cases per language, provider-specific Mayura payloads,
native-script rejection, unchanged correct sentences, article comparisons,
inconsistent excerpts, invalid input, real WAV decoding/chunk assembly, timeouts,
HTTP failures/rate limits, safe logs, client contracts, cancellation, retries,
URL cleanup and stale results. Mocked native fixtures test contracts, not model
accuracy or fluent translations.

Manual browser validation used the actual custom picker, backend and providers
for Tamil, Punjabi and Odia; it covered correction, native explanation, optional
phrasing, English reply, native meaning, state clearing between selections and
actual Bulbul playback. Desktop dark and mobile light layouts were inspected.
The narrow layout had client/scroll width 374/374px, with no horizontal overflow.
The viewport override and original theme were restored after testing.

Genuine screenshots:

- [Tamil feedback and playable English audio](evidence/screenshots/tamil-learning.jpg)
- [Punjabi native feedback and meaning](evidence/screenshots/punjabi-learning.jpg)
- [Odia native feedback and meaning](evidence/screenshots/odia-learning.jpg)
- [Odia mobile light theme](evidence/screenshots/odia-mobile-light.jpg)

To reproduce offline checks, use the README test commands. For a fresh live
matrix, start the local backend and run from `apps/api`:

```powershell
.\.venv\Scripts\python.exe scripts/verify_hackathon.py --live
```

This explicitly consumes Sarvam credits and overwrites the evidence file with
the new run. Review provider errors honestly rather than retrying until every
result appears green. Original rechecks in this report are separate records.

## Changed files

| Files | Purpose |
| --- | --- |
| `README.md`, `docs/architecture.md`, `docs/text-tutor.md`, this report | Accurate scope, setup, workflow and evidence |
| `apps/api/.env.example`, `apps/api/app/core/config.py` | Backend-only learning-tool deadline |
| `apps/api/app/main.py`, `apps/api/app/routes/learning.py` | Real speech and meaning routes |
| `apps/api/app/schemas/learning.py`, `apps/api/app/services/learning.py` | Validated official Bulbul and Mayura integration |
| `apps/api/app/schemas/tutor.py`, `apps/api/app/services/tutor.py` | Teaching/English output consistency and targeted guard fix |
| `apps/api/tests/test_languages.py`, `test_learning.py`, `test_multilingual_quality.py` in the same tests folder | Endpoint inventory and multilingual/product regressions |
| `apps/api/scripts/verify_hackathon.py` | Explicit opt-in live verification |
| `apps/web/src/lib/api.ts`, `api.test.ts` | Binary audio, typed meaning, safe errors and client regressions |
| `apps/web/src/features/practice/LearningActions.tsx`, `LearningActions.test.tsx` | Real user-triggered tools, lifecycle and interaction tests |
| `TutorResult.tsx`, `types.ts`, `practice.css`, `PracticePage.test.tsx` in the same practice folder | Attach tools to real feedback; audio sizing; all-ten correction rendering |
| `docs/evidence/live-validation.json`, four screenshots above | Synthetic live results and real UI evidence |

## Remaining limitations

There is no public application or published video. No leaderboard score increase
was verified. Teaching and translation nuance, gender choices and semantic
preservation need fluent native review; availability depends on account credits
and provider health. Some valid requests can still exhaust quality repair.
Script presence is weaker than language identification. Native-language TTS,
general reverse translation, browser voice input, authentication, saved history
and progress are outside this change. Paid routes remain intended for a
controlled demo until access and spend controls are implemented.
