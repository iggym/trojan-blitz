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
