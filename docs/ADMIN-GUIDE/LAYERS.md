# Layers: your school on top of the base

The planner's config comes in two parts:

- **The base, `config/`.**  What the project ships: sensible, generic defaults.  The tier framework, the questionnaire, the glossary, the calculators, the AI guidance, the legal framing, and the menus.  It names no institution.  Contacts point at the reserved `example.edu` domain, and the catalogs (services, mappings, bundles, software, DMP templates) are empty.
- **Your layer, `layers/<your-school>/`.**  Only what your school changes: your name and logo, your contacts, your services and prices, your policies where they differ from the defaults.  Same file names as the base, same shape, but partial.  A file you don't touch isn't in your layer at all.

At build time the planner lays your layer over the base.  When the project ships an update, it lands in `config/` and flows into your build wherever your layer is silent.  Where your layer has spoken, yours wins, and the **review queue** tells you when the base changed underneath you.

`layers/northwinds/` is the demo university's layer.  It's the reference: every kind of change a school makes is in there somewhere, and the project uses it to test this workflow on every update.

- [Choosing the layer](#choosing-the-layer)
- [Writing a layer](#writing-a-layer)
- [Starting your school's layer](#starting-your-schools-layer)
- [Already edited config/ directly?](#already-edited-config-directly) — moving an existing fork onto a layer
- [Keeping your layer current](#keeping-your-layer-current) — audit or enforce
- [Reviewing an update](#reviewing-an-update) — the workflow
- [How the queue sees your config](#how-the-queue-sees-your-config)
- [What layers don't cover](#what-layers-dont-cover)

---

## Choosing the layer

The build uses, in order:

1. `ORDP_LAYER=<name>` in the environment (also a Docker build arg)
2. the name in `.ordp-layer` at the repo root (one line; commit it in your fork — upstream doesn't ship this file, so it never conflicts)
3. `northwinds`

`ORDP_LAYER=none` builds the bare base, which is handy for seeing exactly what the project ships.

`npm run build:config` prints which layer it used:

```
  Base: config/   Layer: layers/drexel/ (from .ordp-layer)
```

---

## Writing a layer

Put a file in your layer at the same path as the base file it changes, holding only what you change.

**Change a value:**

```yaml
# layers/drexel/meta.yaml
institution:
  name: "Drexel University"
  short_name: "Drexel"
  logo: "/custom/drexel-horizontal.png"
contact:
  security: "security@example.drexel.edu"
```

Everything else in `meta.yaml` (the feature flags, the AI disclosure copy, the cost disclaimer) still comes from the base.

**Add, change, or drop list entries.**  Entries are matched by their identity: `slug` for services, tiers, bundles, software and retention schedules; `id` for questions and AI guides; `term` for glossary entries; `service` + `tier` together for mappings; `to` for menu entries.

```yaml
# layers/drexel/acronyms.yaml
acronyms:
  - term: "PHI"                       # exists in the base: merge into it
    long_def: |
      PHI requires storage and handling that meet HIPAA's safeguards.  At
      Drexel, that means ...
  - term: "URCF"                      # new: added to the glossary
    expansion: "University Research Computing Facility"
    short_def: "Drexel's HPC and research storage group"
  - term: "SU"                        # we don't use this: drop it
    _remove: true
```

**Directives** (stripped from the build output):

| Directive | Where | Means |
|---|---|---|
| `_remove: true` | a list entry | We don't offer this.  Drop it. |
| `_replace: true` | a list entry or a map | Use mine as written.  Don't merge it with the base. |
| `_replace: [key, ...]` | a map | These children are mine wholesale. |
| `_remove: [key, ...]` | a map | Drop these keys. |

Lists whose entries have no identity (the help FAQ, footer links, office hours) are replaced whole: if your layer sets the list, your list is the list.

**Other files.**  A Markdown or template file in your layer (a DMP template, an export template) replaces the base file of the same path, or adds a new one.

**Mistakes are loud.**  A list entry with no identity fails the build with a message naming the file and the list, because the build can't tell which base entry it means.  `npm run build:config` then validates the merged result exactly as before.

---

## Starting your school's layer

1. **Fork and clone** the project (see [QUICKSTART.md](./QUICKSTART.md)).
2. **Make the layer:** `mkdir layers/<your-school>` and `echo <your-school> > .ordp-layer`.
3. **Bring your catalog.**  The base has no services, so start from Northwinds' files as a worked example: copy `layers/northwinds/{services,mappings,bundles,software}.yaml` and `layers/northwinds/dmp-templates/` into your layer and rewrite them.  Or write them fresh.  [CUSTOMIZE.md](./CUSTOMIZE.md) documents every field.  Set `default_targets` in your `calculators.yaml` so the calculators can add their results to the slate.
4. **Rebrand:** `meta.yaml`, `help.yaml`, `tier-workflow.yaml` contacts, and so on.  `npm run review:upstream` ends with a list of every base piece whose `example.edu` stand-in contact you still use.
5. **Build:** `npm run build:config && npm run dev`.
6. **Choose a review mode.**  Add `layers/<your-school>/layer.yaml` with `review: audit` while you work through the first review, then switch it to `review: enforce` ([why](#keeping-your-layer-current)).
7. **First review.**  Run `npm run review:upstream`.  Because your layer has never reviewed anything, every base unit is "new: decide" (several hundred of them).  This is the one-time pass where your school reads the defaults and decides, piece by piece, what to keep.  Work it in batches by file; `--accept <unit> ...` records just the ones you've settled.  When you're through, `npm run review:upstream -- --accept` records the rest and writes `layers/<your-school>/reviewed.yaml`.  Commit it.

From then on, the queue only shows what changed.

---

## Already edited config/ directly?

Before layers, a school customized by editing `config/` in place, and every update meant hand-merging the project's generic content into theirs.  To move onto a layer, use `layer:from-config`.  It compares your edited copy against the new base and writes only the differences as a layer:

```bash
# 1. Save your customized config/ before you take the update
cp -r config ../my-old-config

# 2. Take the update (upstream's config/ is now the generic base)
git fetch upstream && git merge upstream/main     # take upstream's side for config/

# 3. Turn your old copy into a layer
npm run layer:from-config -- ../my-old-config drexel
echo drexel > .ordp-layer

# 4. Check it builds what you had, then run your first review
npm run build:config && npm run dev
npm run review:upstream
```

What it does:
- **Writes only the differences.**  Values, list entries and template files that match the new base are left out, so the base supplies them.
- **Keeps what's newer than your copy.**  Something in the base that your copy doesn't have is treated as new since you copied it, not as something you removed, so it stays in.  Pass `--strict` to decline everything your copy lacks.  That reproduces your old build exactly, at the cost of opting out of anything upstream added since.
- **Keeps your calculators' slate targets.**  If your copy predates `default_targets`, it writes the targets the app used to assume (`hpc-storage`, `hpc-compute`, `hpc-gpu`).

Your new layer carries everything that differed from the base, including the demo content you inherited and never changed: Northwinds' wording that is now generic in the base.  The first review is where you sort those out: keep what's really yours, and delete the overrides you never meant to make.

---

## Keeping your layer current

**Your layer has to keep up with our versions.**  The base keeps improving: regulations change, guidance gets corrected, and new features read new settings.  Your layer only stays correct if someone at your school looks at each update against what your layer says.  A layer that falls behind still builds.  It just quietly stops being true: an override can hide a correction we made, and a new default can go live without anyone at your school having read it.

`reviewed.yaml` is the record of how far your layer has kept up.  Its `review` setting decides how hard the build holds you to it:

```yaml
# layers/<your-school>/layer.yaml
review: enforce      # audit (the default) | enforce | off
```

| Mode | Locally | In CI |
|---|---|---|
| `audit` | `build:config` prints what's waiting: decisions, and changes flowing in that nobody has marked seen. | Same.  The build passes. |
| `enforce` | Prints the same, plus a warning that CI will fail, so work in progress still runs. | **The build fails** until the review is fully recorded: every decision made, every flowing-in change marked seen.  In other words, until your layer has seen this exact version of the base. |
| `off` | Silent. | Silent. |

"In CI" means the `CI` environment variable is set, as Woodpecker, GitHub Actions and GitLab all do.  `ORDP_REVIEW=audit` (or `enforce`, or `off`) overrides the setting for one run.  For example, run a hotfix build with `audit` and do the review right after.

**We recommend `enforce`** once your first review is done.  It turns "someone should look at what changed" into a step nobody can skip.  `audit` suits a school still doing its first pass, or one that reviews on a schedule rather than on every update.  The Northwinds layer runs `enforce`: any change to the base has to record its review of the demo in the same commit, so the project runs the same routine it asks of you.

For other pipelines, `npm run review:upstream -- --check` exits non-zero while anything needs a decision, and `--check=all` while anything at all is unrecorded.

The review queue only notices changes to the base.  Guidance can also go stale on its own when a regulation or publisher policy changes.  For the AI guides, the build also warns when a guide's `reviewed` date is old.  Set those dates in your layer once you've checked the guides against your own policy; see [MONTHLY-CHECKS.md](./MONTHLY-CHECKS.md#stale-ai-guides-built-into-npm-run-buildconfig).

---

## Reviewing an update

This is the routine whenever you pull a new version of the project.  It's written so that a person or an AI agent can follow it step by step.  Either way, a person at your school owns the decisions.

### 1. Bring the update in on a branch

```bash
git checkout -b update-$(date +%Y-%m-%d)
git fetch upstream
git merge upstream/main
```

`config/` and `layers/` shouldn't conflict: upstream changes the base, and you change your layer.  If `config/` does conflict, someone edited the base directly.  Take upstream's version of the base file, then move your edit into your layer.

### 2. Read the queue

```bash
npm run review:upstream > review.md
```

It has up to four sections:

| Section | What happened | What to do |
|---|---|---|
| **New in the base: decide** | Upstream added something: a glossary term, a calculator, an AI guide, a meta setting. | Read it.  Use it as shipped (do nothing), write your own version in your layer, or decline it (`_remove: true`). |
| **Changed under your override: re-read** | Upstream changed something your layer overrides or declines.  The diff shows exactly what changed. | Keep yours, fold their change into yours, or drop your override and take theirs.  **This is the section that needs judgment.**  An improvement upstream won't reach your researchers until you carry it over. |
| **Changed upstream, flowing in as shipped** | You use these as shipped, so the change is already in your build. | Skim.  Add `--all-diffs` to see the diffs.  If one doesn't fit your school, override it now. |
| **Gone from the base** | Upstream removed something. | If your layer still sets it, it's now your own addition.  Keep it or delete it. |

### 3. Make the decisions in your layer

Each decision is an edit to `layers/<your-school>/`, using the patterns in [Writing a layer](#writing-a-layer).  Some things to check as you go:

- **Policy content** (retention schedules, tier definitions, workflow steps, legal text): compare against your school's actual policy documents, not the base's wording.  Where your policy says something different, override.  Where it says the same thing more specifically, override with the specific version.
- **New features** that read config (a new menu entry, a new calculator): make sure they point at your services and your pages.
- **Anything you're unsure of**: leave it out of the accept (step 5) so it stays in the queue, and flag it for a person.

### 4. Validate

```bash
npm run build:config     # merges, validates, and reports anything left in the queue
npm test
npm run dev              # walk the wizard, the services page, and the AI guidance
```

### 5. Record the review

```bash
npm run review:upstream -- --accept                # everything, or:
npm run review:upstream -- --accept 'acronyms.yaml#acronyms[PHI]' ...
```

This writes the current base fingerprints and commit into `layers/<your-school>/reviewed.yaml`.  Commit your layer changes and the ledger together.  The commit message is the record of what you decided and why:

```
Update to upstream 2027-01-10: review the base changes

- acronyms PHI: upstream reworded the long definition; folded into ours
- retention nih-gds: upstream now cites the 2026 policy update; kept our 10-year rule
- calculators.genomics: new preset flows in as shipped
- ai guidance "model-cards": declined for now (pending our AI committee)
```

### 6. Merge and deploy

Merge the branch the way you merge anything else.  With `review: enforce` (see [Keeping your layer current](#keeping-your-layer-current)), CI won't build a version your layer hasn't reviewed.

---

## How the queue sees your config

The queue tracks **units**, the pieces of the base a school might decide about separately:

- each entry in a list with an identity: one service, one glossary term, one tier, one questionnaire question, one menu group
- in maps, the pieces two levels down: `meta.yaml#institution.name`, `meta.yaml#ai_disclosure.banner`, `calculators.yaml#calculator_config.genomics`
- each non-YAML file: one DMP template, one export template

Unit ids read `file#path`, for example `services.yaml#services[hpc-storage]`, `mappings.yaml#mappings[hpc-storage@high]`, `clinical/irb-amendment.yaml#institutional.irb_portal_url`.

For your layer, each unit is in one of three states:
- **used as shipped:** your layer doesn't touch it
- **overridden:** your layer changes any part of it
- **declined:** `_remove`

`reviewed.yaml` records a content fingerprint for every unit, plus the commit the review was done against.  That commit is how the queue reconstructs "what it was" for the diffs.  Don't edit the fingerprints by hand: `--accept` writes them.

`npm run build:config` prints a one-line reminder while your queue has anything to decide.

---

## What layers don't cover

- **Source code.**  `src/` isn't layered.  If you change a component, git merges it like any other code, and [UPGRADING.md](./UPGRADING.md) covers that.
- **Images and other static files** go in `public/custom/` and are referenced from your layer's `meta.yaml`.
- **List order.**  New entries are added at the end of their list.  Most lists are sorted for display (the glossary is alphabetical; services are grouped by category), so this rarely shows.  Where it does, `_replace: [list]` on the parent and write the list in your order.
