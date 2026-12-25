# TALVY — The Language Signal

This redesign applies to the existing landing page and text-practice workspace.
It adds no routes, backend integrations, dependencies, or simulated voice controls.

## Audit and design decisions

The previous frontend used a native select, serif display headings, rotated
illustrations, and a framed notebook layout. The working tutor request flow,
ten-language endpoint, cancellation/retry behavior, script fonts, and original
geometric T/sound-wave logo were retained.

The new system uses Space Grotesk for selected English display headings and
DM Sans for the interface. Script-specific Noto Sans families are shared globally
so landing-page samples and the language picker receive the same fallbacks as
feedback. Native explanations have normal case, normal letter spacing, and
comfortable line height. The waveform is a static brand motif, not a recording
indicator. Examples are explicitly identified as prewritten.

Semantic variables live in `apps/web/src/index.css`; components use those roles
instead of individual colour values.

| Role | Light | Dark |
| --- | --- | --- |
| Background | #F5F7F3 | #101713 |
| Surface | #FFFFFF | #1B2520 |
| Elevated surface | #FFFFFF | #232F28 |
| Primary text | #1F2923 | #F2F5F0 |
| Secondary text | #657168 | #A6B3A8 |
| Accent | #355D48 | #B8DDBE |
| Soft accent | #E7F0E7 | #293B30 |
| Border | #DFE5DE | #39463E |
| Annotation/error | #9B563E | #E7AA90 |

Supplementary semantic tokens cover hover, text on primary buttons, control
outlines, annotation backgrounds, shadows, and the intentionally dark footer.
Calculated contrast: light secondary text/background 4.73:1; dark secondary
text/elevated surface 6.39:1; light primary-button text 7.47:1; dark primary-button
text 10.51:1. These calculations are not a full accessibility certification.

## Components and preserved behavior

- `Button`: primary, secondary, tertiary, and disabled variants; anchors use the
  same style vocabulary while retaining link semantics.
- `IconButton`: accessible label, focus/hover tooltip, Escape dismissal.
- `ThemeToggle`: whole-application light/dark preference; storage failure does
  not break the current session. System changes are followed until an explicit
  choice. Storage events synchronize preferences between open tabs.
- `theme.js`: synchronous head script sets the theme and native colour scheme
  before React/styles render. No first-paint screenshot timing guarantee was
  measured; bootstrap ordering and preference selection are automated tests.
- `LanguagePicker`: editable ARIA combobox with native/English/ID search, exact
  ID preference, active-descendant announcements, arrow navigation, Enter,
  Escape, Tab, pointer selection, outside dismissal, and disabled/loading states.
  It uses only metadata from the existing API. There is no native select.
- Existing example segments, correction reveal/reset, navigation, and footer
  links remain functional.
- Feedback order: corrected English, changes, native explanation, optional
  natural expression, tutor reply. Original text remains expandable. Correct
  sentences retain the existing positive status and show no invented changes.
- Existing input validation, provider error messages, abort controllers,
  duplicate-submission guard, and stale-response protection remain in place.
- Reduced-motion preferences disable transition/reveal effects and spinning.

## Verification performed

| Check | Result |
| --- | --- |
| Frontend Vitest suite | 39 passed, 4 test files |
| Backend unittest suite | 43 passed, mocked provider responses |
| TypeScript | `tsc --noEmit` passed through the build command |
| Production build | Passed after final CSS fixes |
| JavaScript dependency tree | `npm.cmd ls --depth=0` passed |
| Python dependencies | `python -m pip check` passed |
| Whitespace | `git diff --check` passed |
| Backend changes during this redesign | None, verified against a file-hash snapshot |
| Dependency manifests/lockfile | Unchanged during this redesign |

Browser inspection covered landing and practice pages at reported CSS viewport
widths 1440, 768, 391, and 320, including light/dark surfaces, native-script names,
sample switching, native search, keyboard navigation/dismissal, mobile navigation,
theme persistence after reload and navigation, and real Tamil feedback.

All ten language selections/rendering paths are covered by mocked frontend tests.
Tamil, Hindi, Telugu, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi,
and Odia names were visually inspected in the custom menu (scrolling to the
remaining options). This does not certify linguistic accuracy of AI explanations
in all ten languages or prove every Noto web font downloaded successfully.

A real backend/Sarvam request for `I enjoy learning English.` returned successful
Tamil feedback through the redesigned workspace. This is the live verification
performed during the redesign, distinct from mocked regression tests and earlier
Stage 4 provider checks.

Browser checks caught and fixed a left-clipped mobile popover, invisible compact
waveform bars, and 320px horizontal overflow caused by minimum body width plus a
vertical scrollbar. Final narrow checks compared document scroll width against
client width: both were 304px at the reported 320px viewport. The open practice
popover was fully inside those bounds. Temporary viewport overrides were reset.

## Files changed for this redesign

Paths are relative to the repository root. Earlier Stage 4 fixes are not included
in this inventory.

| File | Purpose |
| --- | --- |
| apps/web/index.html | Theme bootstrap, font loading, page metadata |
| apps/web/public/theme.js | Preference/system theme before first application paint |
| apps/web/public/favicon.svg | Original T mark with matching light/dark treatment |
| apps/web/src/index.css | Shared theme, typography, controls, landing layouts |
| apps/web/src/components/Button.tsx | Shared action variants |
| apps/web/src/components/IconButton.tsx | Icon control and accessible tooltip |
| apps/web/src/components/ThemeToggle.tsx | Persisted theme preference |
| apps/web/src/components/ThemeToggle.test.tsx | Bootstrap, persistence, system, storage failure tests |
| apps/web/src/components/LanguagePicker.tsx | Searchable accessible language control |
| apps/web/src/components/LanguagePicker.test.tsx | Search, keyboard, pointer, dismissal, disabled tests |
| apps/web/src/components/Navigation.tsx | Shared theme action and practice entry |
| apps/web/src/components/Hero.tsx | Language Signal headline and working calls to action |
| apps/web/src/components/ProductPreview.tsx | Explicit example transformation and sample controls |
| apps/web/src/components/Features.tsx | Purposeful feature hierarchy and multilingual specimen |
| apps/web/src/components/HowItWorks.tsx | Actual text-learning journey and practice link |
| apps/web/src/features/practice/PracticePage.tsx | Refined workspace, shared controls, preserved tutor flow |
| apps/web/src/features/practice/TutorResult.tsx | Requested feedback ordering |
| apps/web/src/features/practice/practice.css | Responsive, theme-aware learning surfaces |
| apps/web/src/features/practice/PracticePage.test.tsx | Existing workflow coverage adapted to the custom control |
| docs/language-signal.md | Design decisions, file inventory, evidence and limitations |

## Remaining limitations

- Google-hosted fonts need network access; system sans-serif fallbacks remain.
- No screen-reader hardware/browser matrix or automated accessibility audit was
  run. Keyboard behavior and ARIA state are tested, with visual focus inspection.
- Error, timeout, retry, cancellation, and stale-response scenarios are automated
  mocked tests; a real rate limit/provider outage was not deliberately created
  during this visual redesign.
- AI teaching quality remains variable. Earlier Stage 4 live samples included a
  contradictory summary and an unnecessary mistake entry. Prompt clarification
  does not prove those semantic provider limitations are solved.
- Voice UI, playback, history, and progress remain absent until real functionality
  is implemented. Existing backend speech-to-text was left unchanged.

No commit, push, or deployment was performed.
