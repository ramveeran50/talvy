# Selective Aceternity UI audit

## Existing application

TALVY currently exposes a public landing page (`/`) and a public text-practice
workspace (`/practice`). There is no authentication/session provider and no
Speak, Progress or Profile page. The practice screen has one learning workflow;
correction, translation and audio actions are parts of its feedback, not separate
Learn content views. Saaras is available through a backend upload endpoint, which
does not constitute a Speak UI card.

Installed frontend foundations include React, React Router, Tailwind, Lucide and
Motion. Radix Tabs, Tabler, Three.js and React Three Fiber are not declared direct
dependencies. Existing Motion use belongs to unrelated landing reveal effects;
the language demo and marquee use CSS and native timers without Motion imports.

## Component-by-component decision

The [official component catalog](https://ui.aceternity.com/ai-recommendations)
lists the following dependencies for the selected free components. This is an
audit, not an installation instruction or approval to add those dependencies.

| Selection | Catalog dependencies | Decision for the current repository |
| --- | --- | --- |
| [Sidebar](https://ui.aceternity.com/components/sidebar) | `motion`, `@tabler/icons-react` | Suitable later for authenticated desktop navigation; currently deferred because that shell/pages do not exist. Reuse Lucide and React Router when adapting, without adding Tabler or migrating to Next.js. |
| Custom mobile bottom navigation | Existing React Router and Lucide suffice | Defer until genuine routes exist. Do not use Floating Dock, fake links, disabled placeholder pages, or duplicate the landing/practice pages. |
| [Animated Tabs](https://ui.aceternity.com/components/tabs) | `@radix-ui/react-tabs` | Do not add tabs to a single workflow or repurpose the landing examples. Reconsider only if Learn gains distinct content views. |
| [Card Spotlight](https://ui.aceternity.com/components/card-spotlight) | `motion`; registry dependency `canvas-reveal-effect` | Do not import the default effect. Its Canvas Reveal dependency adds `three`, `@react-three/fiber` and `@types/three`, contrary to this task's shader/3D/dependency limits. A Speak card is also absent. |

No selected component currently has an appropriate insertion point under the
requested constraints. Adding one would require new features, nonexistent
destinations, unnecessary tabs, or effects outside the permitted design. The
previous explicit decision to defer authenticated app navigation remains intact.

For a future real app shell, the free Sidebar's composition may be adapted to
TALVY tokens and Lucide icons, with accessible current-route indicators, keyboard
controls and reduced motion. Its built-in mobile overlay should not replace the
requested custom fixed bottom bar. None of that is presented as implemented.

## Licensing

Aceternity's [official full reference](https://ui.aceternity.com/llms-full.txt)
permits free components in personal/commercial projects and excludes redistribution
as a competing component library. The [licensing page](https://ui.aceternity.com/licence),
labelled for Pro, also contains source-redistribution restrictions and separate
third-party terms. These statements should not be treated as a blanket MIT grant
for publishing copied files in a public repository. Check the exact source file's
applicable licence and preserve any required notices before future reuse.

No vendor source, paid Pro component, template, package or licence agreement was
installed, copied, purchased or accepted during this audit.

## Preservation and validation

Only this audit document was added. Landing markup, copy, styling, fonts,
language animation implementation, routes, practice controls, backend integrations
and package manifests were preserved. Existing uncommitted work was not discarded.

| Check | Result |
| --- | --- |
| Full frontend suite | 105 tests passed across seven files |
| TypeScript and production build | Passed |
| Real 375px practice viewport | Client/scroll widths 359/359px; no horizontal overflow |
| Application/configuration/assets hash comparison | No changes |

The existing navigation/language-selection/reset/reduced-motion tests remain
part of that suite. The authenticated bottom bar/sidebar cannot be validated
before those pages and authentication exist. No paid API calls were made for
this audit, and the temporary browser viewport was restored after inspection.

No staging, commit, push or deployment is part of this change.
