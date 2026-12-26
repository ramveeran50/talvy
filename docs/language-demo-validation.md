# Language demo and responsive validation

## Agreed scope

The repository currently has `/` and `/practice`, no authentication, and no
Speak, Progress or Profile pages. The project owner explicitly chose to defer
the five-tab mobile navigation and desktop sidebar until those prerequisites
exist. No fake routes, disabled feature destinations or authentication scaffolding
were added. Existing landing navigation remains intact and has regression tests.

## Implemented behavior

- Ten native-language labels and both existing samples' explanations live in
  one static `demoLanguages` object. They remain clearly marked prewritten examples
  and are never substituted for live tutor feedback.
- Only the explanation, its language label and the active language indicator
  change during cycling. Existing English prompts, original/corrected sentences,
  notes, typography, colour tokens, section order and other landing copy remain.
  The existing five-language-plus-summary strip now shows the requested ten-language
  marquee. Selecting the existing conversation tabs still switches those samples.
- CSS crossfades explanations for 300ms ease-out, moving the leaving explanation
  upward 8px. A 92px minimum reserve matches the original two-line desktop Tamil
  explanation. Stacked, inaccessible inactive layers reserve the longest native
  explanation's space, avoiding height changes when switching languages.
- A four-second interval cycles languages. Hover/focus pause independently.
  Manual language selection stops automatic explanation cycling until reset.
  Reset returns to Tamil, preserves the chosen English sample, and restarts the
  timer once hover/focus pauses are released.
- A duplicated CSS marquee moves right-to-left by -50% over 40 seconds, with
  equal-width copies large enough to cover the visible strip and soft edge masks.
  The active language is underlined. Clicking selects that language and pauses
  the marquee for three seconds; another click renews that pause. Hover pauses
  it, and keyboard focus uses a static row to keep the focused option visible.
- Only the original ten controls are keyboard/screen-reader accessible. The
  visual duplicate has `aria-hidden` and no Tab stops, but accepts pointer clicks.
  Controls use `aria-pressed`, explanations use `aria-live="polite"`, and native
  content has the matching `lang` attribute.
- Reduced motion disables automatic cycling, fades and marquee movement, hides
  the duplicate and wraps the ten native buttons into a static row. Existing Noto
  font declarations were reused without new dependencies or API calls.

## Validation

| Check | Result |
| --- | --- |
| Complete frontend Vitest suite | 105 passed across seven files |
| TypeScript | Passed (`tsc --noEmit`) |
| Production build | Passed after the final CSS refinement |
| Browser width 375px | Client/scroll widths 359/359px; no horizontal page overflow |
| Browser width 768px | Client/scroll widths 751/751px; no horizontal page overflow |
| Browser width 1440px | Client/scroll widths 1423/1423px; no horizontal page overflow |
| Native fonts | Browser font checks passed for all ten language examples |

Scrollbar space explains the difference between viewport and client widths.
Browser zoom was accounted for when setting the requested CSS widths; temporary
viewport overrides were reset after testing.

All ten selections were exercised through the real browser at mobile width for
both samples. English sentences stayed unchanged and the reserved explanation
height stayed constant across each sample's ten languages. Final everyday-sample
reserve measured about 121.8px on mobile and 92px on tablet/desktop. The longer
work example reserved about 151.8px on mobile. These are font/device measurements,
not a guarantee against every possible web-font swap on other systems.

Browser checks also covered reset, resumed cycling after focus leaves, pointer
selection, the three-second pause flag, keyboard visibility, and the existing
mobile menu/Escape behavior. Reduced-motion logic is covered by automated media
preference tests and inspection of the delivered CSS fallback; the browser's
actual system preference during manual inspection was normal motion. No physical
screen-reader or operating-system accessibility matrix was performed.

Hash comparison against the task's starting snapshot confirms no backend,
practice workspace, API client, branding, shared theme/font CSS or dependency
files changed. Previous uncommitted Sarvam integration work was preserved. No
backend tests or paid API calls were repeated for this static frontend change.

## Exact files changed in this task

1. `apps/web/src/components/Hero.tsx` — share demo selection with the existing preview/strip.
2. `apps/web/src/components/ProductPreview.tsx` — native explanations, CSS transition layers and reset.
3. `apps/web/src/components/demoLanguages.ts` — centralized static language copy (new).
4. `apps/web/src/components/useDemoLanguage.ts` — cycling, pause reasons and reduced-motion preference (new).
5. `apps/web/src/components/LanguageMarquee.tsx` — accessible duplicated language controls (new).
6. `apps/web/src/components/language-demo.css` — scoped CSS animations and fallbacks (new).
7. `apps/web/src/components/LanguageDemo.test.tsx` — language, timer, pause, selection, reset and cleanup tests (new).
8. `apps/web/src/components/Navigation.test.tsx` — existing real routes and mobile menu tests (new).
9. `docs/language-demo-validation.md` — this report (new).

The new animations use CSS and browser timers. The pre-existing Motion usage in
unrelated reveal components was left intact. Static translations still benefit
from fluent native review. Authentication-dependent application navigation remains
deferred by request. Nothing was staged, committed, pushed or deployed.
