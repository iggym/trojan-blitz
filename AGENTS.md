# AGENTS.md — TrojanBlitz Execution Contract

## Stack Constraints (Non-Negotiable)
- **Runtime:** Pure vanilla HTML5, CSS3, ES6+ JavaScript. Zero build step.
- **Forbidden:** npm, Node build pipelines, React, TypeScript, JSX, Babel, Vite, Tailwind CSS.
- **Allowed CDNs Only:**
  - `https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js` (functional motion)
  - `https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js` (client-side white-label single-file IP export)
- **Hosting:** Cloudflare Pages static root (`index.html`, `engine.js`, `targets.json`).
- **Payments:** Stripe Payment Link placeholder (`REPLACE_WITH_STRIPE_PAYMENT_LINK`) + Monday Fedwire modal details.

## Visual Design System
- **Aesthetic:** Stripe meets Apple meets Airbnb. High-trust executive clarity.
- **Palette:**
  - Surface primary: `#FFFFFF`
  - Surface subtle: `#F7F8FA`
  - Ink primary: `#0A2540`
  - Ink muted: `#4B5563`
  - Hairline borders: `#E5E7EB`
  - Dynamic brand accent (`--brand-accent`): defaults to `#635BFF`, overridden at runtime by target profile.
- **Forbidden Themes:** No void-black backgrounds, no International Orange, no cyberpunk/neon gimmicks.

## Shared DOM ID Contract (`@ui` <-> `@logic`)
`@ui` must render these exact IDs; `@logic` binds exclusively to them:
- `#brand-badge`, `#brand-name`, `#brand-headline`, `#brand-subhead`
- `#diagnostic-inputs` (container for 4 range sliders with `data-metric` attributes)
- `#kpi-annual-waste`, `#kpi-90d-recovery`, `#kpi-payback-days`, `#kpi-risk-score`
- `#findings-list` (target-specific public findings & remediation roadmap)
- `#buyout-banner`, `#btn-stripe-lock`, `#btn-wire-modal`, `#btn-export-preview`
- `#warroom-drawer`, `#btn-toggle-warroom`, `#countdown-clock`
- `#target-selector`, `#pipeline-table-body`, `#form-add-target`
- `#output-email`, `#output-ip-agreement`, `#btn-copy-email`, `#btn-copy-url`, `#btn-export-zip`
