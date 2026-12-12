---
name: demolab-motion
description: Upgrades zero-build vanilla web apps with photorealistic full-screen backdrops, interactive Canvas/SVG data visualizations, and 60fps GSAP motion graphics while preserving single-file offline export and executive clarity.
---

# DemoLab Motion, Photorealism & Data-Viz Skill

## 1. Non-Negotiable Guardrails
- **Zero-Build Stack:** Pure HTML5, CSS3, ES6+ JS + existing GSAP 3.12.5 & JSZip 3.10.1 CDNs only. Do NOT add Three.js, Chart.js, D3, npm, or build steps.
- **Contract Preservation:** Keep 100% of existing DOM IDs in `AGENTS.md`, hidden-by-default War-Room gating (`?mode=warroom` / `Shift+W`), and live Stripe Payment Links in `targets.json` untouched.
- **Executive Legibility First:** Photorealistic backdrops sit behind frosted Apple/Stripe glass surfaces (`backdrop-filter: blur(24px) saturate(160%)`, `rgba(255, 255, 255, 0.84)`). Text contrast on all interactive cards must remain `>= 7:1` (`#0A2540` ink).
- **Single-File Export Parity:** Any local backdrop in `./assets/` MUST be base64-inlined (or fall back seamlessly to the procedural WebGL/Canvas studio backdrop) when `JSZip` compiles the client handover `index.html`.

## 2. Photorealistic Full-Screen Backgrounds
- **Layer Stack (Full-Viewport Fixed):**
  1. **Primary Photographic Layer:** Full-bleed `object-fit: cover` photorealistic architectural/studio backdrop (`./assets/bg-<vertical>.webp` or curated high-res fallback) with slow Ken Burns ambient drift (`scale 1.0 -> 1.06` over 24s) and subtle mouse-parallax depth (`max ±10px`, GPU-composited `translate3d`).
  2. **Procedural Photorealistic Fallback (Zero-Network Guarantee):** If an image asset is absent or offline, render a multi-layer Canvas 2D architectural studio light-field (soft sunlit glass caustics, subtle volumetric bokeh, realistic architectural depth gradient, and 2% photographic film grain) tinted softly by `--brand-accent`.
  3. **Executive Scrim:** Subtle radial luminance veil so hero typography and glass cards float crisply without visual noise.

## 3. Delightful Interactive Data Visualizations (Native SVG + Canvas 2D)
Render three synchronized, zero-dependency interactive visualizations that react at 60fps whenever any of the 4 diagnostic sliders move:
1. **12-Month Cumulative Waste vs. Recovery Spline Chart (`#viz-trajectory`):**
   - Dual-curve smooth Bezier SVG area chart comparing *"Status Quo Burn"* vs. *"Post-Deployment Recovery"*.
   - Animated vertical milestone marker at the **90-Day / Jan 1 Cliff** with a pulsing radar beacon.
   - Interactive hover crosshair with floating glass tooltip showing exact month-by-month dollar delta.
2. **Compliance & Exposure Radial Gauge (`#viz-risk-gauge`):**
   - Precision architectural SVG arc gauge with segmented severity ticks, smooth GSAP arc-length + needle spring interpolation, and dynamic color shift (`#0F766E` -> `#D97706` -> `#DC2626`).
3. **Payback & ROI Waterfall Bar (`#viz-roi-waterfall`):**
   - Animated horizontal stacked/waterfall breakdown contrasting **Acquisition Cost ($12k/$15k)** against **90-Day Recovery** and **Annualized Value**, visually dwarfing the ticket price.

## 4. Motion Graphics, Interactive Animations & Visual Effects
- **Choreographed Entrance:** GSAP staggered hero & bento-card reveal (`y: 24 -> 0`, `opacity: 0 -> 1`, `power3.out`, `< 900ms` total so executives are never delayed).
- **Live Signal Flow Motion Graphic:** Animated SVG fiber-optic data-pulse paths connecting the Diagnostic Inputs panel -> KPI Strip -> Findings Roadmap; pulse velocity subtly accelerates when risk exposure rises.
- **Tactile Micro-Interactions:**
  - Magnetic cursor-tracked specular glass sheen (`--mx`, `--my`) across primary cards and CTA buttons.
  - Custom animated slider thumbs with floating live-value pill and spring scale on drag.
  - Smooth GSAP digit rolling on all KPI counters + subtle emerald pulse ring when Payback drops under 30 days.
  - Scroll-linked reveal (`IntersectionObserver` + GSAP) on Findings Roadmap cards with animated severity indicator bars.
- **Performance & Accessibility:**
  - Animate `transform`, `opacity`, and SVG `stroke-dashoffset` exclusively (zero layout thrashing).
  - Pause ambient canvas/parallax loops on `document.hidden` and honor `@media (prefers-reduced-motion: reduce)`.
