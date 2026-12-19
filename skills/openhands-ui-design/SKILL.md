---
name: openhands-ui-design
description: >
  Design and review the OpenHands Agent Canvas UI using its real tokens,
  component patterns and Playwright verification. Use for any change to the
  home, sidebar, composer, onboarding, model/OpenRouter setup, conversation,
  settings or responsive layout.
triggers:
  - /openhands-ui
---

# OpenHands Agent Canvas UI Design

Use this skill before changing any Canvas screen or reviewing a UI diff. The
goal is a designed, calm, high-contrast product, not a generic AI dashboard.

## Read first

- `src/tailwind.css` — semantic tokens and component utilities.
- `src/index.css` — base shell, typography, markdown and font imports.
- `src/themes/color-theme/` — palettes and how a theme is applied.
- `src/components/features/home`, `sidebar`, `chat`, `onboarding`, `settings`.
- `src/styles/visual-refresh.css` — the current product-level visual layer.

## Design brief (mandatory)

Before changing a screen, write or update the project's
`docs/design-brief.md` from `docs/DESIGN-BRIEF-TEMPLATE.md` and load the
`design-brief` skill. The brief must cover the problem, users/jobs, goals,
metrics, constraints, flows, screen/state inventory, visual direction,
references, decisions and evidence. Do not implement UI before the brief
exists; update it when a decision changes and link it in the final answer/PR.

## Visual language

- Warm graphite, not pure black: use `--oh-color-base`, `--oh-surface`,
  `--oh-surface-raised`, `--oh-surface-deep`, `--oh-border*`.
- Brass is the accent: `--oh-accent` (`#c9b974` in the neutral theme). Use it
  for focus, active markers, selected cards and the primary home action. Do not
  introduce a second accent.
- Editorial hierarchy: one clear title, one short subtitle, one primary action.
  Display headings use the bundled Outfit family; body copy uses the system
  stack. Tighten display tracking; keep body line-height at 1.5–1.6.
- Surfaces: quiet 1px borders, one inset highlight, one soft shadow. Avoid
  stacked borders, loud gradients, glassmorphism and purple AI glow.
- Motion: 150–300 ms, explain state (slide, lift, selection), never decorate.
  Always respect `prefers-reduced-motion`.

## Tokens

Use the existing aliases rather than raw hex values:

| Purpose                    | Token                                         |
| -------------------------- | --------------------------------------------- |
| App background             | `--oh-color-base` / `bg-canvas-base`          |
| Panel                      | `--oh-surface` / `bg-surface`                 |
| Raised card                | `--oh-surface-raised` / `bg-surface-raised`   |
| Deep inset / menu          | `--oh-surface-deep`                           |
| Primary ink                | `--oh-contrast` / `text-contrast`             |
| Secondary ink              | `--oh-text-secondary` / `text-text-secondary` |
| Muted ink                  | `--oh-muted` / `text-muted`                   |
| Border                     | `--oh-border`, `--oh-border-subtle`           |
| Accent / focus             | `--oh-accent`, `--oh-focus`                   |
| Success / danger / warning | `--oh-success`, `--oh-danger`, `--oh-warning` |

If a token is missing, add it once to `tailwind.css` and map it through the
theme system. Do not scatter one-off colors through components.

## Layout rules

- App shell: sidebar 300px default (240–560 resizable), content max-width
  `max-w-200` on the home launcher.
- Home: keep the composer as the focal point; the title sits above it with one
  eyebrow and one subtitle. Do not add a second competing hero.
- Composer: one rounded surface, readable placeholder, model + workspace chips
  below, send button as the only filled accent control on Home.
- Cards: 12–16px radius, 12–16px padding, one icon row, a 14px semibold title
  and a two-line description. Whole card is the hit target; hover lifts 1–2px.
- Sidebar: brand row, one primary “New Chat”, grouped nav, conversation list,
  then Getting Started. Active nav gets a 2px brass inset marker, not a heavy
  fill.
- Onboarding: one card, segmented progress, brass current step, selected agent
  card with a brass border and check. Keep the LLM/OpenRouter setup in the
  Basic view unless a custom endpoint is genuinely needed.
- Conversation: readable message column (~72ch), clear user/agent distinction,
  no giant empty band above the first message. The composer is sticky and keeps
  the same grammar as Home.
- Settings: 2-column shell, one section per page, 12px control radius, labels
  above fields, helper text below. No dropdown for a value that fits in a row.

## OpenRouter / LLM setup

- A normal OpenRouter setup is a Basic flow: Authentication → Provider →
  Model → API key. Do not show AWS, API version or raw base URL unless the user
  opens All/Advanced or enters a custom endpoint.
- `https://openrouter.ai/api/v1` is a known default base URL. Keep it out of
  the custom-endpoint path.
- Show the selected model as provider + readable model name; keep the full id in
  the tooltip. Use a free/default badge only when the backend reports it.
- API key fields are write-only: show a masked value and a clear “key set”
  state; never echo the key.

## Anti-patterns

- Generic AI look: purple/blue gradient blobs, glass cards, huge rounded
  rectangles, every surface the same value.
- Low-contrast gray text on a near-black background.
- Three competing primary buttons on one screen.
- Truncating a model id to 10 characters; show the meaningful tail and keep the
  full id in the title.
- Hiding required controls behind “Advanced” without a Basic path that works.
- Adding animation that does not communicate state.
- Changing shared tokens for one screen; use a scoped class or a variant.

## Verification

1. `npm run typecheck` and eslint on touched files.
2. Playwright at 1440×1000, 768×1024 and 390×844.
3. Check console errors, failed requests, keyboard focus order, visible focus,
   contrast and reduced-motion.
4. For Home, confirm the composer remains usable at 390px and the sidebar
   drawer opens/closes.
5. For onboarding, walk Agent → Set up LLM → Say hello; confirm the Basic view
   appears for OpenRouter and the selected agent has a visible brass state.
6. For settings, confirm labels, helper text and save/disabled states.

## Output

Report what changed, the exact screens/viewports tested, commands run and
anything not verified. Never claim a visual pass from code inspection alone.
