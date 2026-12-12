# AUDIT.md — TrojanBlitz DemoLab Visual Upgrade Verification

**Auditor:** @verifier  **Scope:** `index.html` (2460 lines), `engine.js` (4201 lines), `assets/bg-studio.webp`, unmodified `targets.json` (25 targets) against `AGENTS.md`, `.agents/skills/demolab-motion/SKILL.md`, `.agents/rules/model-routing.md`.
**Method:** headless Google Chrome via Playwright against a temporary `python3 -m http.server` (stopped afterwards) at **1440×900** and **768×1024 (touch)**, plus the real JSZip export (`#btn-export-zip` → download → unzip → open from `file://` in a directory with no `assets/`). ~150 assertions across three scripts (kept in the conversation scratch dir: `t1.py` main UI, `t2.py` viz/XSS/fallback, `t3.py` export).

## Overall Verdict: **PASS** (0 Critical, 0 High)

| Severity | Count | Items |
|---|---|---|
| Critical | 0 | — |
| High | 0 | — |
| Medium | 2 | M1, M2 (both **pre-existing**, carried from the Phase 1-3 audit below; unchanged by the DemoLab upgrade) |
| Low | 2 | L1 (favicon 404 console error), L2 (invalid `#cfg` stripe link → dead placeholder href) |
| Info | 2 | I1, I2 |

No regression introduced by the DemoLab upgrade. All 9 checklist items pass. Working tree: only `engine.js` + `index.html` modified; `targets.json` untouched; no new files except this `AUDIT.md`.

## Checklist Results

| # | Item | Result | Evidence |
|---|---|---|---|
| 1 | Zero console/page errors (default, sliders, `?mode=warroom`, `Shift+W`, standalone) | **PASS*** | 0 `pageerror`s everywhere. Only console error on the HTTP-served page is `GET /favicon.ico 404` (**L1**). `?mode=warroom`, `Shift+W`, `?t=` pages and both standalone viewports: 0 errors of any kind. |
| 2 | DOM ID parity | **PASS** | All 25 `AGENTS.md` IDs + 8 DemoLab IDs (`bg-stage bg-photo bg-canvas viz-trajectory viz-risk-gauge viz-roi-waterfall signal-flow-svg kpi-payback-card`) present on both viewports; exactly 4 `input[type=range][data-metric]` (`seats, monthlySpend, manualHours, riskExposure`). |
| 3 | Live Stripe links intact | **PASS** | `git diff targets.json` empty. `?t=humanly` ($15k) → `https://buy.stripe.com/aFa9AS85RfnuetZ5yQ4sQ3R`; `?t=take2` ($12k) → `https://buy.stripe.com/cNi3cu4TF2AI0D98L24sQ3S` (both viewports, equal to `targets.json`, no `REPLACE_WITH_…`). targets.json: 14 × $15k + 11 × $12k, all `buy.stripe.com`. Same live link present in the exported standalone. |
| 4 | War-Room gating | **PASS** | Default: `#warroom-drawer`/`#btn-toggle-warroom` `hidden`, `display:none`, 0×0. `?mode=warroom`: toggle visible (138×44), drawer open and toggles closed/open (`aria-hidden` flips). `Shift+W`: toggle + drawer revealed. 0 errors in each. |
| 5 | XSS on `#cfg=` | **PASS** | 3 hostile payloads (`<img onerror>`, `<svg onload>`, `<script>`, `"><img…`, `javascript:`/`data:` stripeLink, `javascript:`/`url(javascript:)`/CSS-breakout accent, `</script>` headline): `window.__xss` undefined, 0 dialogs, 0 elements with inline event handlers, 0 `javascript:`/`data:` anchors, accent falls back to `#635BFF`, brand text rendered as inert text, body not hidden. Hostile config → ZIP export → standalone: `__xss` undefined. (See M1/L2 for the remaining non-script risks.) |
| 6a | Viz render | **PASS** | `#viz-trajectory`: 4 non-empty `<path>`s; `#viz-risk-gauge`: 2 arc paths + needle + 21 ticks; `#viz-roi-waterfall`: 20 `.waterfall-*` nodes. |
| 6b | Live reaction to all 4 sliders | **PASS** | Each slider (via `input` events and a real mouse drag): KPIs, floating `.slider-pill` text + `--slider-pct`, waterfall bars (`scaleX` 0.028 → ~0.25) and ROI badge (e.g. 83.1x → 131.2x), gauge `stroke-dashoffset`/needle rotation/colour all change. Gauge colour: `#0F766E` (13) → `#D97706` (67) → `#DC2626` (99). `--signal-duration` 3.00s (risk 10) ↔ 0.90s (risk 100). Trajectory path `d` changes on spend/risk; on seats/hours the shape is scale-normalised (**I1**) but y-axis labels and tooltip dollars update. Real drag sets `.is-dragging` on pill (`scale(1.1)`). `#kpi-payback-card` gets `.is-fast-payback` at 3 days (<30). |
| 6c | Tooltip | **PASS** | pointermove over `#viz-trajectory`: `.viz-tooltip` opacity 1, visible, e.g. `Month 8 Cumulative — Status Quo Burn $2,938,667 / Recovery Value $2,237,906 / Net Dollar Delta +$2,222,906`. |
| 6d | Background photo + fallback | **PASS** | `#bg-photo` → `/assets/bg-studio.webp`, `naturalWidth` 1344, `data-loaded="true"`, canvas opacity 0. With the file request aborted: `#bg-photo.is-hidden`, `#bg-canvas` opacity 1 and painted (713 distinct colours sampled, 1541×963 desktop / 822×1096 iPad), 0 uncaught errors (only the blocked request's own network-failure log). |
| 7 | Responsive + contrast | **PASS** | `scrollWidth == clientWidth` (1440/1440 and 768/768), also in War-Room mode. Glass cards (`.card .kpi-card .viz-card .finding-card #buyout-banner .hero .topbar .methodology-note`): `rgba(255,255,255,0.86)`, `backdrop-filter: blur(24px) saturate(1.6)`, ink `rgb(10,37,64)`; contrast 15.5:1 on white, 11.3:1 even in the worst case (backdrop pure black) — ≥7:1 requirement met. |
| 8 | JSZip single-file export | **PASS** | ZIP = `index.html` + `README-HANDOVER.txt` (90.9 KB). Opened from `file://` with no `assets/`: 0 War-Room DOM/CSS/script/`targets.json`/`jszip` tokens; no `#output-*`, pipeline, ZIP-export or `Shift+W` handler; `#bg-photo` is `data:image/webp;base64,…` (naturalWidth 1344); all 3 viz render and react to sliders (KPIs `$678,689→$2,266,262`, ROI `32.6x→108.8x`, signal 1.11s→2.67s); tooltip works; 0 console/page errors at both viewports; no horizontal overflow; live Stripe link retained. Resilience: GSAP CDN blocked → still renders, 0 uncaught exceptions; corrupted inline image → Canvas 2D fallback paints. Only external script is GSAP 3.12.5. |
| 9 | Zero-build stack | **PASS** | No `package.json`, `node_modules`, bundler config or new files. `index.html` scripts: GSAP 3.12.5, JSZip 3.10.1, `./engine.js` only. No Three/Chart.js/D3/dynamic `import()`. |

Additional: findings-roadmap cards reveal via IntersectionObserver (opacity 0 → 1 on scroll; always 1 under `prefers-reduced-motion`) — see I2.

## Findings

### Medium (pre-existing, not regressions)
**M1 — `#cfg=` accepts an arbitrary `https://` `stripePaymentLink`.** Re-verified: `#cfg={"company":"Evil","stripePaymentLink":"https://evil.example/pay"}` → `#btn-stripe-lock` href `https://evil.example/pay` (phishing via crafted link; `javascript:`/`data:` are correctly rejected). **Fix (@logic):** in `sanitizeTarget`, ignore `stripePaymentLink` from `#cfg` unless host is `buy.stripe.com`/`checkout.stripe.com`, or only accept it for built-in `targets.json` records.
**M2 — Exported white-label `index.html` still contains seller artifacts:** "Lock Exclusive Rights Before Monday Close", `$15,000/$47,000`, Fedwire modal naming "TrojanBlitz IP Holdings LLC" with `REPLACE_WITH_FEDWIRE_ROUTING`/`REPLACE_WITH_ACCOUNT_NUMBER`. Correct for the pre-sale preview, wrong for a delivered artifact (unchanged since the Phase 1-3 audit M3; the task spec only required War-Room removal, which passes). **Fix:** wrap banner + wire modal in `SELLER_CTA_START/END` markers and strip in `compileWhiteLabelHtml`.

### Low
**L1 — `favicon.ico` 404 logged as a console error on every default load** (Chrome logs it as `console.error`; `file://` standalone unaffected). Breaks a strict "0 console errors" gate on Cloudflare Pages. **Fix (@ui, 1 line):** `<link rel="icon" href="data:,">` (or inline SVG data-URI) in `<head>`; the export inherits it.
**L2 — Invalid `#cfg` `stripePaymentLink` yields a dead button.** `{"stripePaymentLink":"javascript:alert(1)"}` is safely rejected, but the button href becomes the literal `REPLACE_WITH_STRIPE_PAYMENT_LINK` instead of falling back to the live link in `state.config`/`targets.json` (a cfg with *no* link correctly gets the live link). **Fix (@logic):** fall back to `state.config.stripePaymentLink` when sanitisation rejects the value.

### Info
**I1 —** `#viz-trajectory` curves are normalised to the series max, so changing only *seats* or *manualHours* (which scale both curves proportionally) leaves path `d` unchanged; axis labels (`$5.1M …`) and tooltip values do update. By design, not a defect.
**I2 —** `.finding-card`s start at opacity 0 until scrolled into view, so a *full-page* screenshot/print before scrolling shows an empty Findings section. Visible after scroll and under reduced-motion; consider a `beforeprint`/no-IO fallback if PDF export of the page matters.

## Not tested / limits
Safari/Firefox rendering (Chrome only); real iPad touch pinch/scroll physics (emulated touch viewport only); 60fps frame-timing profiling; GSAP CDN availability in production (offline degradation verified).

---

# Archived: Phase 1-3 Audit (previous content, retained for traceability)

# AUDIT.md — TrojanBlitz Security, Integration & Quality Audit

**Auditor:** @verifier  **Scope:** `index.html` (1540 lines), `engine.js` (2035 lines), `targets.json` (15 targets), against `AGENTS.md` / `GOALS.md` / `PLAN.md`.
**Method:** full read of all three files + live headless-Chrome 158 tests (Playwright) over HTTP and `file://`: DOM parity, hostile `#cfg=` / `?t=` payloads, War-Room visibility, real ZIP export → unzip → re-open standalone, hostile-payload export, `file://` (XMLSerializer-fallback) export, 390 / 768 / 820 px touch viewports. Test scripts: `scratch/t1.py`, `scratch/t2.py` (artifact scratch dir).

## Overall Verdict: **PASS** (0 Critical, 0 High)

No remediation is *required* to ship. Four Medium items are strongly recommended before sending links to real prospects (M1, M2, M3 are business/trust-relevant for a $47k IP sale). Fixes are listed with exact file/line.

| Sev | Count |
|---|---|
| Critical | 0 |
| High | 0 |
| Medium | 4 |
| Low | 9 |
| Pass | 14 areas |

---

## Findings

### Medium

**M1 — `#cfg=` accepts an arbitrary attacker-chosen `https://` payment URL (phishing via crafted link)** — `engine.js` L267-269 (`sanitizeTarget`), L737-743 (`applyTarget`), L137-152 (`sanitizeStripeUrl`)
Tested: `#cfg=` with `{"stripePaymentLink":"https://evil.example/pay"}` → `#btn-stripe-lock` href becomes `https://evil.example/pay`. `javascript:` is correctly rejected, but anyone can mint a link that renders a branded page with a "Corporate Card Stripe Lock" button pointing at their own site (target-brand spoofing + payment redirection).
**Fix (@logic):** only trust `stripePaymentLink` from `targets.json` / `state.config`. In `sanitizeTarget`, ignore `src.stripePaymentLink` unless `opts.trusted === true` (set only in `hydratePipeline` for built-ins); for `#cfg=` always use `state.config.stripePaymentLink`. (Legit generated `#cfg=` URLs from `buildShareableUrl` L1214-1230 never include it, so nothing breaks.) Optionally also require host `buy.stripe.com` / `checkout.stripe.com` / `*.stripe.com` in `sanitizeStripeUrl`.

**M2 — Prospect-visible `#btn-export-preview` ("Download Executive Brief") downloads the full white-label ZIP** — `index.html` L1362-1364, `engine.js` L1912-1914
Tested: clicking it on the public page downloads `<slug>-trojan-artifact.zip` (complete single-file IP) — contradicting both its label and the $15k–$47k sale model. (Source is viewable anyway, but the one-click button hands it over unprompted.) The standalone export's own `#btn-export-preview` correctly downloads a text brief (L1536-1560 of the generated script).
**Fix (@logic):** bind `#btn-export-preview` on the live page to a text-brief download (reuse the standalone brief logic), and keep the ZIP only on `#btn-export-zip` (War-Room). Alternatively rename the label to match behavior and gate it behind `state.warroomUnlocked`.

**M3 — White-label export still contains TrojanBlitz seller artifacts (buyout banner, Fedwire modal, placeholders)** — `engine.js` `compileWhiteLabelHtml` L1662-1723; `index.html` L1334-1367 (banner), L1377-1429 (modal)
Exported `index.html` retains: "Lock Exclusive Rights Before Monday Close", `$15,000/$47,000` price boxes, `Monday Fedwire IP Transfer` modal naming **"TrojanBlitz IP Holdings LLC"**, bank "Mercury / Column N.A.", `REPLACE_WITH_FEDWIRE_ROUTING` / `REPLACE_WITH_ACCOUNT_NUMBER`, memo `IP-ASSIGNMENT-20261214`, footer "Confidential Executive Readiness Artifact". For a *purchased* artifact deployed on the buyer's own domain this is a leak/embarrassment (the buyer's customers would see wire instructions to a third party and a sale banner). It is correct for the *pre-sale* Play-1 preview, which is why it is Medium, not High.
**Fix (@ui/@logic):** wrap the acquisition `<section>` (L1334-1367) and wire modal (L1377-1429) in `<!-- SELLER_CTA_START/END -->` markers and strip them in `compileWhiteLabelHtml` (add a regex like step 2, L1672), guarding the standalone script (`stripeBtn`, `wireOpen`, `btn-export-preview` lookups are already null-safe). Also note the exported file is **not** dependency-free: it keeps the GSAP CDN `<script>` (allowed by AGENTS.md, degrades gracefully offline) — reword "zero dependency" claims in README-HANDOVER / agreement §3 or inline-pin GSAP.

**M4 — Confidential target list is world-readable** — `targets.json` served at `/targets.json`; War-Room revealed to anyone by `Shift+W` / `?mode=warroom` (`engine.js` L1944-1954, L2003-2005)
Any prospect can fetch `/targets.json` (all 15→25 company names, prices, findings) and press `Shift+W` to see the outreach email, IP agreement template, and pipeline. Currently archetypes only (no real names), but PLAN Phase 4 loads 25 *real* funded targets.
**Fix:** keep real target names out of the deployed `targets.json` (use `#cfg=` links per prospect, or keep real list in War-Room `localStorage` only), and/or require `?mode=warroom` (drop `Shift+W` on production, or gate with a `localStorage` flag). Documented/accepted-by-spec otherwise (GOALS.md).

### Low

- **L1 — No SRI on CDN scripts** — `index.html` L1536-1537 (and exported GSAP tag). Add `integrity="sha384-…" crossorigin="anonymous"` for `gsap@3.12.5` and `jszip@3.10.1` (supply-chain hardening; exact versions already pinned).
- **L2 — `backdrop-filter` lacks `-webkit-` prefix** — `index.html` L71, L731. iPad Safari < 18 ignores it (topbar/modal blur missing; still legible due to `rgba` fallback). Add `-webkit-backdrop-filter` next to each.
- **L3 — Slider touch hit area** — `index.html` L307-318: the range `<input>` is 6px high inside a 44px wrapper; on iPad only the 22px thumb is reliably grabbable (all 4 sliders reported <44px height). Fix: `height: 44px; background: transparent` on the input and draw the 6px track via `::-webkit-slider-runnable-track` (+ `::-moz-range-track`), or add `padding: 19px 0` with `background-clip: content-box`.
- **L4 — Firefox slider fill missing** — `index.html` L340-344: `::-moz-range-track` has an opaque `#E5E7EB` background that hides the inline progress gradient `engine.js` L557-562 sets. Use `::-moz-range-progress { background: var(--brand-accent) }`. (Safari/Chrome fine.)
- **L5 — War-Room toggle overlaps drawer on ≤ ~850px** — `index.html` L878-897 vs L903-916: toggle (z 110, left 20px) floats over the drawer's bottom-left on iPad portrait/phones (verified at 390/768/820). It acts as Close so it works, but can cover the last panel's content. Add `padding-bottom: 80px` to `.warroom-body` or move toggle to `right`/`bottom` clear of drawer.
- **L6 — `Failed to load resource` 404 for `/favicon.ico`** — add `<link rel="icon" href="data:,">` in `<head>` (index.html L4-7; also lands in export).
- **L7 — Clipboard fallback not iOS-safe** — `engine.js` L415-425: hidden `left:-9999px; opacity:0` textarea + `select()` fails on iOS; add `ta.setSelectionRange(0, payload.length)` and `contenteditable`-free `readOnly=false` trick, or position at `top:0` with `font-size:16px`. (Primary `navigator.clipboard.writeText` path works on iPad over HTTPS; War-Room textareas are also manually selectable.)
- **L8 — Hard-coded `rgba(99,91,255,0.05)` active-row tint** ignores `--brand-accent` — `engine.js` L1011; use `color-mix` with a plain fallback or a CSS class.
- **L9 — Minor a11y/robustness:** wire modal has no focus trap / focus restore / body-scroll lock (`engine.js` L824-838); no 25-target cap enforced in `handleAddTargetSubmit` (L1180) though UI says "/ 25"; a `#cfg=` payload whose `slug` equals a built-in slug highlights that built-in row/selector entry (L975-996, L1006). Cosmetic.

### Pass (verified)

| # | Area | Result |
|---|---|---|
| P1 | **DOM ID parity** — all 30 IDs in AGENTS.md + secondaries (`data-metric` ×4, `data-metric-display` ×4, `data-price-tier`, `data-buyout-price`, `data-wire-company`, `data-wire-amount`, `#wire-modal`, `[data-close-wire-modal]` ×2, `#pipeline-cleared`, `#pipeline-progress-bar`, `#pipeline-count`, `#toast`, `#form-add-target` fields `company/vertical/accent/priceTier/buyoutPrice/headline/subhead`) exist in `index.html` and are the exact names `engine.js` binds (L1818-1864). 0 missing at runtime; 0 console/page errors. | **Pass** |
| P2 | **XSS sinks** — `grep` + runtime: zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`/`eval`/`new Function`; all dynamic text via `textContent`/`createElement`. Hostile `#cfg=` (`<img onerror>`, `<script>`, `</title><svg onload>`, `javascript:` href, CSS-breakout accent, `__proto__`, NaN/object numerics) → 0 dialogs, 0 injected nodes, accent falls back to `#635BFF`, no prototype pollution, title safe, stripe href falls back to placeholder. `?t=<script>`, `?t=__proto__`, `?t=constructor` → safely fall back to first target (slug regex-normalised; lookup is array scan, not object key). | **Pass** |
| P3 | **CSS injection** — `accent` strictly `/^#([0-9A-Fa-f]{3}\|[0-9A-Fa-f]{6})$/` at every entry (cfg, storage, form, export), set via `style.setProperty`. | **Pass** |
| P4 | **localStorage poisoning** — stored profiles re-pass `sanitizeTarget`; status whitelisted; numbers clamped (L877-932). | **Pass** |
| P5 | **Export `</script>` breakout / inline JSON** — `safeJsonForScript` escapes `< > & U+2028/9` (L368-375). Hostile export (`company` containing `</script><script>alert(9)</script>`, `</style><img onerror>`, `<!--`) → opened standalone: 0 errors, 0 dialogs, 2 script tags only (GSAP + inline), brand text rendered inert. `<title>` HTML-escaped (L1682). | **Pass** |
| P6 | **Export purge** — ZIP = `index.html` + `README-HANDOVER.txt`. Count of `WARROOM`, `warroom`, `War-Room`, `jszip`, `JSZip`, `engine.js`, `Shift`, `mode=`, `localStorage`, `pipeline`, `countdown`, `output-email`, `Founder` = **0** (both HTTP-fetch path and `file://` XMLSerializer path). | **Pass** |
| P7 | **Standalone functionality** (opened via `file://`) — hydrated brand/findings, KPIs identical to source app (`$544,176 / $97,952 / 14 Days / 88/100`), slider recalcs (`$1,560,960` at \$400k spend), Wire modal opens/closes, placeholder Stripe click toasts instead of dead-linking, text brief downloads, Shift+W is inert, valid JS. `file://` live-app export also valid (3 findings, 0 War-Room nodes). | **Pass** |
| P8 | **Zero-build / allowed CDNs** — repo has only `index.html`, `engine.js`, `targets.json` + docs; no `package.json`, bundler, TS/JSX, Tailwind. Only `gsap@3.12.5` and `jszip@3.10.1` jsDelivr URLs (JSZip stripped from export). | **Pass** |
| P9 | **Palette** — all hexes are on-system (`#FFF/#F7F8FA/#0A2540/#4B5563/#E5E7EB/#635BFF`) + soft tints and semantic severity tints; darkest surfaces are navy `#0A2540`/`#13355A` (toast, toggle) — no void-black, no International Orange, no neon; all 15 target accents are blues/teals/indigo with white-text contrast ≥ 4.5. | **Pass** |
| P10 | **Hidden-by-default War-Room** — `[hidden]{display:none!important}` at `index.html` L49-51 defeats the later `display:flex/inline-flex` on `#warroom-drawer` (L913) / `#btn-toggle-warroom` (L894) / `.modal-overlay` (L726). Verified computed `display:none` for both, all War-Room descendants not visible, with no `?mode`; unlocks only on `?mode=warroom` or `Shift+W` (ignored inside inputs, L779-785, L1944-1954); `Escape` closes. | **Pass** |
| P11 | **iPad Safari / mobile** — viewport meta with `viewport-fit=cover` (L5), `-webkit-appearance:none` + `-webkit-slider-thumb` (L308, L326), `touch-action:pan-y` on sliders, `color-mix()` always preceded by a hex fallback (L125-128, 294-295, 411-413…), `navigator.clipboard` with `execCommand` fallback, no `crypto.randomUUID`/`structuredClone`/optional-chaining-sensitive APIs, `-webkit-text-size-adjust`, no horizontal overflow at 390/768/820 (`scrollWidth == innerWidth`), buttons ≥ 44px, drawer `min(700px,100vw)` with `top/bottom:0` (no `100vh` bug), modal `max-height:90vh` + scroll. | **Pass** (see L2, L3, L5, L7) |
| P12 | **Unsafe links** — Stripe CTA `target=_blank rel="noopener noreferrer"`; non-`https:` URLs rejected (see M1 for host trust). | **Pass** |
| P13 | **targets.json** — valid JSON, 15 unique slugs, all fields within sanitizer limits (no silent truncation), 6-digit hex accents, `buyoutPrice ≥ priceTier`. | **Pass** |
| P14 | **Ownership** — `git status`: only `engine.js`, `index.html` new, `PLAN.md` modified; `targets.json` untouched. | **Pass** |

---

## Recommended remediation order
1. **@logic** — M1 (ignore `stripePaymentLink` from `#cfg=`), M2 (rebind `#btn-export-preview` to text brief), M3 (strip seller CTA/wire modal from export; coordinate marker comments with @ui).
2. **@ui** — M3 markers (`SELLER_CTA_START/END`), L1 SRI, L2 `-webkit-backdrop-filter`, L3/L4 slider hit-area & Firefox progress, L5 drawer padding, L6 favicon.
3. **Process** — M4: do not commit real prospect names to public `targets.json`.

Re-audit available on request; none of the above blocks shipping the current build.
