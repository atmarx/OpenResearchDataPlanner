# Upgrading Guide

How to safely pull upstream changes and migrate between schema versions.

---

## Schema Versioning

OpenResearchDataPlanner uses semantic versioning for configuration schemas:

```yaml
# config/meta.yaml
schema_version: "1.0"
```

- **Major version** (1.x → 2.x): Breaking changes, migration required
- **Minor version** (1.0 → 1.1): New optional features, backwards compatible

The `schema_version` field in `config/meta.yaml` is recorded for upgrade-compatibility tracking but is not currently validated by the build — the build does not warn on an outdated or unrecognized version. `npm run validate:config` checks referential integrity (services, mappings, bundles, retention, DMP templates) and compliance/BAA invariants, not the schema version.

> Don't confuse this with the `schema_version: "1.2"` stamped into exported plan JSON files (`src/composables/useExport.js`, read by the IT Workbench). That versions the export interchange format, not your config.

---

## Checking for Updates

### 1. Add Upstream as Remote

If you haven't already:

```bash
git remote add upstream https://github.com/atmarx/OpenResearchDataPlanner.git
git fetch upstream
```

### 2. View Upstream Changes

```bash
# See what's new
git log upstream/main --oneline -20

# See changes to config schema
git diff HEAD..upstream/main -- config/

# See changes to docs
git diff HEAD..upstream/main -- docs/
```

### 3. Check the Changelog

Review the upstream commit history with `git log upstream/main --oneline` for breaking changes and migration notes.

---

## Safe Upgrade Process

Your config lives in your layer (`layers/<your-school>/`), and upstream ships the base (`config/`), so an update doesn't fight your config.  But your layer still has to **keep up with each version**: every update needs a review, recorded in `reviewed.yaml`, and with `review: enforce` in your `layer.yaml`, CI won't build until it's done ([LAYERS.md → Keeping your layer current](./LAYERS.md#keeping-your-layer-current)).  The full routine, including how to work the review queue, is in **[LAYERS.md → Reviewing an update](./LAYERS.md#reviewing-an-update)**.  In short:

```bash
git checkout -b update-$(date +%Y-%m-%d)
git fetch upstream && git merge upstream/main
npm install
npm run review:upstream > review.md      # what changed in the base, and what needs your decision
#   ...make the decisions in layers/<your-school>/...
npm run build:config && npm test && npm run dev
npm run review:upstream -- --accept      # record the review
git commit -am "Update: review the base changes"   # say what you decided and why
```

Git conflicts, when they happen, come from code: `package.json` and `src/` if you changed components.  If `config/` conflicts, someone edited the base directly.  Take upstream's version of the base file, then move your edit into your layer.

Still customizing `config/` in place?  [LAYERS.md → Already edited config/ directly?](./LAYERS.md#already-edited-config-directly) moves you onto a layer in one command.

---

## Version Migration Guide

### 1.0 (current)

`schema_version: "1.0"` is the only config schema released so far (tag `v1.0.0`). There is no 1.1 schema yet — keep `schema_version: "1.0"` in `meta.yaml`.

Notes for configs written against early 1.0 snapshots:

- `comparison_features` on a service accepts either a bare level or an object with an optional detail — both render in the compare modal:
   ```yaml
   comparison_features:
     gpu_available: full            # bare level: full | partial | none

     batch_jobs:                    # object form, adds a detail string
       value: full
       detail: "SLURM batch queue"
   ```
- `meta.yaml` `links` is now a list of `{ label, url }`. The legacy object form (`links: { privacy: url, ... }`) still renders.
- **Config layers.**  `config/` is now the generic base, and a school's changes live in `layers/<name>/`.  The Northwinds demo moved to `layers/northwinds/`: its services, mappings, bundles, software list and DMP templates, plus its name, contacts and branding.  Forks that edited `config/` in place: see [LAYERS.md → Already edited config/ directly?](./LAYERS.md#already-edited-config-directly).
- **Calculator slate targets** moved from code into `calculators.yaml` `default_targets` (`storage` / `cpu` / `gpu` → a service slug).  The base leaves them null.  Before this, the app assumed `hpc-storage`, `hpc-compute` and `hpc-gpu`; set them in your layer, or `layer:from-config` sets them for you.
- **Service families** are a new file, `config/service-families.yaml`.  The base ships it empty and the build stops with `Config file not found` without it, so copy it from upstream.  To use it, add families in your layer and `family:` / `option:` to the member services: see [CUSTOMIZE.md → service-families.yaml](./CUSTOMIZE.md#service-familiesyaml).  Nothing changes for a catalog with no families.
- **1.1.0: storage families and cost advice.**  A service family can set `rate_basis: gb_month` (a "your own tier" line budgeted from dollars per GB a month) and `explainers:` (ids from `explainers.yaml`).  The base ships two new explainers, `keeping-cloud-costs-down` and `keeping-storage-costs-down`; with a layer in `review: enforce` they appear in your review queue.  DMP templates gain `service.in_dollars` and `service.sizing_label`: a template that prints `{{number service.estimate}} TB` for a service budgeted in dollars needs the guard shown in `layers/northwinds/dmp-templates/cloud-storage/default.md`.
- **1.1.1: applying a reviewer's file.**  `npm run apply-edits -- <file.json>` writes the `config` rewrites from a suggest-edits file into your layer, changing only each value and leaving comments alone.  Nothing to change in your config.  See [SUGGEST-EDITS.md](SUGGEST-EDITS.md#applying-a-file).
- **1.1.2: draft notice.**  `meta.draft_notice` puts a bar reading "DRAFT COPY - OPEN FOR REVIEW" (your wording) at the top of every page, with a button that turns on suggest-edits mode.  It ships off, so nothing changes until you set `enabled: true` in your layer.  The home page also lays its doors out by how many there are, so a site with the AI content off shows two centred doors and no empty column.  And with the AI content off, suggest-edits mode shows it anyway (menus, home page door, banner, footer line), so reviewers see the section they are approving.
- **1.1.3: a fix for 1.1.2.**  In 1.1.2, pressing "Suggest a change" raised an error: picking text still worked, but the crosshair pointer never showed.  If you deployed 1.1.2, take this one.  The reviewer flow is also shorter: the draft bar's button goes straight to picking text, and Download asks for the reviewer's name first.  Nothing to change in your config.
- **1.1.4: docs and demo wording.**  Adds the cost and value master plan (`docs/COST-VALUE-MODEL.md`).  The Northwinds demo now says its Research VDI runs on "Settling Fog", StratusQuo's cloud software on a campus-owned cluster.  No app or base config change: nothing to do in your layer.
- **1.2.0: Get Help's contact buttons are live.  Check yours before you deploy.**  They used to say "This planner is a demo" on every site.  Now email opens the researcher's mail app and links open, using `contact_options` in `help.yaml`, and the urgent contact and phone are shown.  A layer that never set these sends people to the base's `example.edu` placeholders.  To keep the old notices, set `demo_site: true` in your layer's `meta.yaml`.  If your layer overrides `contact_options`, update the "Save & Continue Later" description, which used to promise a link; `email_link` is gone.
- **1.2.0: saved plans.**  Researchers can keep several plans in their browser, and move one with a plan file.  Nothing to configure; the plan each person has now is picked up.  **Calculators** now ask how often compute work happens and budget the monthly figure.  Before, a job's total was billed every month, so compute added to a slate from `/calculators` was overstated.
- **1.2.0: cloud comparison.**  `config/cloud-prices.yaml` is a new required file; the build stops with `Config file not found` without it.  Nothing shows until a service in your layer sets `cloud_equivalent`: see [CUSTOMIZE.md → cloud-prices.yaml](./CUSTOMIZE.md#cloud-pricesyaml)
- **1.2.1: `billing_period` now changes the math.  Check yours.**  It used to be only a label, and every price was billed monthly: a `one-time` $150 consulting hour came to $5,400 on a 3-year grant.  `one-time` is now charged once, and `year` once a year.  If you divided a yearly price by 12 to work around this, put the yearly price back or set the period to `month`.  A DMP template for a one-time service should print `{{service.total_cost}}`, not `monthly_cost`.
- **1.3.0: prompt caching in the LLM calculator.**  Researchers can say how much of their input repeats, and the estimate counts the saving.  It starts at zero, so nothing changes until they do.  Models carry a `cache` row (`read`, `write`, `min_tokens`, `opt_in`); a model your layer adds without one is charged full price.  If your layer replaces the calculator's `tips`, the old "saves 50-90%" line is out of date
- **1.3.0: the LLM calculator asks where you'd buy the model.**  Straight from the provider, through Azure, or Azure kept in the US (10% more).  Researchers start on "straight from the provider", at the same prices as before.  If your school buys through Azure, set `default: true` on that route in your layer and remove the others: see [CUSTOMIZE.md → buy_through](./CUSTOMIZE.md#where-the-school-buys-llms-buy_through)
- **1.3.0: walkthroughs page.**  `/walkthroughs` plays your own videos of the planner, listed in `help-videos.yaml`.  It stays hidden until one is `ready: true`, so there's nothing to do unless you want it.  If your layer replaces the header menus wholesale, add the entry yourself.  See [CUSTOMIZE.md → help-videos.yaml](./CUSTOMIZE.md#help-videosyaml)
- The header menus come from two new files: `config/navigation.yaml` (the menus) and `config/ai-guidance/catalog.yaml` (the AI guide list, also read by the `/ai` home page).  Both are required, and the build stops with `Config file not found` without `navigation.yaml`.  Copy them from upstream, then adjust labels and blurbs to your institution.  See [CUSTOMIZE.md → navigation.yaml](./CUSTOMIZE.md#navigationyaml).

---

### Future Versions

This section will be updated with migration instructions for each release.

Check the [GitHub Releases](https://github.com/atmarx/OpenResearchDataPlanner/releases) for version-specific notes.

---

## Handling Breaking Changes

When a major version introduces breaking changes:

### 1. Read the Migration Guide

Each major version will have specific migration instructions in this file.

### 2. Use the Migration Script (if provided)

```bash
# Example (future versions may provide this)
npm run migrate:config -- --from 1.0 --to 2.0
```

### 3. Manual Migration

For complex changes, you may need to:

1. Export your current config as reference
2. Start from the new version's example config
3. Manually transfer your customizations
4. Validate and test thoroughly

---

## Preserving Customizations

Config customizations belong in your layer: see [LAYERS.md](./LAYERS.md).  The review queue keeps track of them across updates, so you don't need a hand-kept list.

Code customizations (`src/`) aren't layered.  Keep a short `CUSTOMIZATIONS.md` listing the components you changed and why, and expect to review those files during an update:

```
CUSTOMIZATIONS.md
----------------
- src/components/wizard/CustomStep.vue (added custom step)
```

---

## Pinning to a Version

If you need stability over new features:

```bash
# Tag your known-good state
git tag v1.0-stable

# Later, return to it
git checkout v1.0-stable
```

However, we recommend staying reasonably current for:
- Security updates
- Bug fixes
- Community support

---

## Getting Help with Upgrades

If you encounter upgrade issues:

1. Check [VALIDATION.md](./VALIDATION.md) for error solutions
2. Review the upstream commit history (`git log upstream/main --oneline`) for breaking changes
3. Open a GitHub issue with:
   - Your current version
   - Target version
   - Error messages
   - Your config structure (sanitized)

---

## Changelog

See [GitHub Releases](https://github.com/atmarx/OpenResearchDataPlanner/releases) for the full release history.

### Recent Versions

| Version | Date | Notes |
|---------|------|-------|
| 1.0.0 | 2026-04-16 | Initial release (config `schema_version: "1.0"`) |
| 1.1.0 | 2026-12-18 | Service families (cloud sizes and storage tiers, with bring-your-own-size budgeting), cost explainers, suggest-edits mode, the IT Workbench's plan checks, the starting-point note on every output, a reworked LLM API estimator.  Config `schema_version` is still `"1.0"`; plan export files are `1.3` |
| 1.1.1 | 2026-12-18 | `npm run apply-edits` (write a suggest-edits file into a layer); the cloud-cost lesson docs |
| 1.1.2 | 2026-12-18 | Draft notice bar (`meta.draft_notice`); suggest-edits mode shows a switched-off AI section to reviewers; the home page fills its row whatever the number of doors |
| 1.1.3 | 2026-12-21 | Fix: suggest-edits picker raised an error when armed (1.1.2); one-press picking from the draft bar; Download asks for a name; a test that every script declares the names it uses |
| 1.1.4 | 2026-12-21 | Cost and value master plan added to the docs; Northwinds demo names its on-prem cluster (Settling Fog); no app change |
| 1.2.0 | 2026-12-22 | Saved plans and plan files; calculators on the Estimate step; fix: compute calculators' totals were billed every month; Get Help contacts are live links (`meta.demo_site` keeps the demo notices); service details say what a commercial cloud lists for the same thing; Claude Opus 5.6 and Sonnet 5.6 in the LLM calculator |
| 1.2.1 | 2026-12-22 | Fix: one-time and yearly services were billed every month (`billing_period` now drives the math); the build warns on a billing period it doesn't know; Northwinds bundles resized and rebuilt around what each job needs |
| 1.3.0 | 2026-12-23 | The LLM calculator prices models as bought direct, through Azure, or through Azure in the US, adds five models Microsoft hosts, and counts prompt caching; H200, B200 and B300 cloud prices; a walkthroughs page, hidden until it has a video |

<!-- Future versions will be added here -->
