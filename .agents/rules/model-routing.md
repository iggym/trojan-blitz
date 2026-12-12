# Antigravity Model Routing & Collision Guardrails

## Role-to-Model Map
- **Coordinator:** Gemini 4 Carbon
- **@ui:** Gemini 4 Hydrogen
- **@logic:** Gemini 4 Neon
- **@verifier:** Claude Sonnet 5.5

## File Ownership Locks (Strict)
1. `@ui` writes ONLY `index.html`. Never modify `engine.js` or `targets.json`.
2. `@logic` writes ONLY `engine.js` and `targets.json`. Never modify `index.html`.
3. `@verifier` reads all files and writes ONLY `AUDIT.md`.
4. `Coordinator` enforces the shared DOM ID contract in `AGENTS.md` before marking any phase complete.

## Execution Rules
- Execute Phase 1 (`@ui` and `@logic`) in parallel.
- Do not install npm packages, bundlers, or build tools.
- Maximum 2 remediation loops per `@verifier` finding before escalating to the user.
