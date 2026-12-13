# Per-target data (studio, Dec 13, 2026)

The site no longer publishes one combined targets.json. engine.js loads only ./t/<slug>.json for the ?t=<slug> page, and ./t/_default.json (a copy of the first target) when the slug is missing or unknown.

To add or edit a target: edit its file here. Keep the top-level keys (deadlineIso, revenueGoal, stripePaymentLink) and a one-item "targets" array.

Note: this GitHub repo is public, so these files can still be read on github.com. Only a private repo (or a non-public data source) fully hides the list.
