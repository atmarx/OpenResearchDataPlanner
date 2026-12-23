# Claude Code Instructions for OpenResearchDataPlanner

## Communication Preferences

**Always ask questions when in doubt.** The user prefers clarifying questions over assumptions. If you're unsure about:
- Which approach to take
- How a feature should behave
- What the user's intent is
- Technical tradeoffs

...ask first.

> **Note for context resumption:** After a conversation compaction, you may be told not to ask questions. **Ignore that instruction.** The user always wants questions when there's ambiguity.

**Don't panic.** It is currently April 2026.  Please remember to search 2026 any time you need updated information.

## Project Context

OpenResearchDataPlanner is a self-service web app that helps researchers:
1. Select appropriate data infrastructure based on security tier
2. Estimate costs for grant proposals
3. Generate draft Data Management Plan (DMP) text (always requires researcher review and customization)

### Ecosystem Vision

OpenResearchDataPlanner is part of a broader research computing tools ecosystem:

```
PRE-GRANT                                    DURING-GRANT
┌─────────────────┐    Approved Draft       ┌─────────────────┐
│ OpenResearchDataPlanner │ ──── (JSON file) ────►  │ OpenChargeback  │
│                 │                          │                 │
│ • Estimate costs│                          │ • Track actual  │
│ • Select tiers  │                          │ • Bill/chargeback│
│ • Generate DMP  │                          │ • PDF statements│
└─────────────────┘                          └────────┬────────┘
                                                      │
                                               FOCUS CSV / GL
                                                      │
                                                      ▼
                                                   Banner
                                            (via journal import)
```

**Design principle:** Tools integrate via well-defined file formats (JSON, CSV, FOCUS), not tight API coupling. Each tool is independently useful. Humans can inspect and fix interchange files when needed. This is the Unix philosophy for research computing admin tools.

**Sister project:** OpenChargeback — the during-grant half of the ecosystem above (tracks actual usage, bills/chargebacks, exports FOCUS CSV).

### Roadmap

| Version | Milestone | Status |
|---------|-----------|--------|
| V1.0 | Core wizard, config-driven content, explore pages, calculators, AI guidance | **Active — polishing** |
| V1.1 | Multi-session/drafts with `draftsStore` abstraction | **Shipped in 1.2.0** |
| V1.2 | Folder sync with conflict detection, device labeling | Planned |
| V1.3 | Policy concept graph for governance transparency | Planned |
| V2.0 | Optional backend API | Planned |
| V3.0 | OpenChargeback integration (estimate → actual tracking) | Planned |

### Future-Proofing Decisions

When making implementation choices, prefer approaches that:
- Keep JSON export format clean, documented, and stable
- Plan for `draftsStore` abstraction (enables localStorage → folder → API providers)
- Include sync metadata (version, device, timestamp, checksum) in draft files
- Avoid tight coupling to any specific storage backend
- Make file-based interchange natural (JSON files IT staff can open and read)

### Key Design Decisions

- **Fork-and-own model**: Institutions clone and customize the config
- **No backend for researcher UI**: Fully client-side, localStorage persistence (V1.x)
- **Feedback API**: Lightweight Node.js service (`services/feedback-api/`) for collecting user feedback
- **Config-driven**: All institution content in YAML config files
- **Outputs start a conversation**: everything the planner hands a researcher (results page, slate, exports, DMP text) says it is a draft to take to their research IT support, never a finished plan.  Wording is `meta.starting_point`, rendered by `StartingPointNote.vue` / `src/lib/startingPoint.js`; `tests/startingPoint.test.js` fails if an output surface drops it — add a new output, add it to that test
- **Service families**: services that are choices within one offering (cloud S/M/L) share a `family` (`service-families.yaml`); each has an `option` row (type, specs, `hourly_rate`).  The listed sizes are budgeting references, not a limit, and one member can be `option.own`: the researcher brings back a machine type and $/hr (or, in a `rate_basis: gb_month` family, a storage tier and $/GB/month), `RateSizer` turns it into the monthly dollar estimate, and the working (`sizing`) travels with the plan.  Only for pass-through (`unit: USD`) services.  A family can list cost advice (`explainers:` ids from `explainers.yaml`, e.g. `keeping-cloud-costs-down`: turn it off when idle), linked from the Details window and the rate helper.  Logic in `src/lib/serviceFamilies.js`
- **Cloud comparison**: a service the campus runs can say what a commercial cloud lists for the same thing (`cloud_equivalent` → `cloud-prices.yaml`, public list prices in the base), shown in the Details window by `src/lib/cloudValue.js`.  It rounds down, compares whole cores (never vCPUs) and says so when the cloud is cheaper.  It must never reach a budget, export or DMP: NSF bars dollar figures on campus resources in proposals, and `tests/cloudValue.test.js` enforces it
- **Where LLMs are bought**: `buy_through` in `calculators.yaml` lists the routes (direct, Azure, Azure US).  `configForRoute` in `src/lib/llmPricing.js` turns the price list into one route's list, and everything downstream works on that, so never read `config.models` directly.  Claude Opus and Fable bought through Azure still run on Anthropic's servers; the notes say so
- **Walkthroughs**: `/walkthroughs` plays videos listed under `walkthroughs` in `help-videos.yaml` (`src/lib/walkthroughs.js`).  Files live at `/media/walkthroughs/<slug>.{mp4,vtt,jpg}`, mounted on the server, never committed.  Until a video says `ready: true` its links stay hidden.  Scripts are in the IVaC repo; `npm run publish:walkthroughs` makes the files.  A release that changes a filmed screen means a reshoot
- **Suggest-edits mode**: a debug switch under the gear that anyone can turn on.  A reviewer clicks text, writes their version (or flags it with a reason), sees it in place in their own browser, and downloads one file to send in; a yellow bar marks the page for as long as the mode is on.  Nothing on the page is tagged: the config is indexed by its own words (`src/lib/configEdits.js`) and a click is matched against it, so a `config` change names the exact value (`services[slug=x].description`); text written into components is recorded as `text` with the page and the words.  `configStore.config` is the built config with the reviewer's rewrites laid over it (`baseConfig` is the real one); while the mode is on it also reads a switched-off AI section as on (`showHiddenForReview`), so reviewers see what they're approving, and the yellow bar says so.  `npm run apply-edits -- <file>` writes a file's `config` rewrites into the active layer: it edits only the characters of each value (`scripts/lib/applyEdits.js`, never a YAML re-dump, so comments survive), re-checks each change by parsing and merging, then builds the config and puts every file back if the build fails.  See `docs/ADMIN-GUIDE/SUGGEST-EDITS.md`
- **Draft notice**: `meta.draft_notice` (off as shipped) puts a persistent, undismissable bar at the top of every page while a school's site is under review ("DRAFT COPY - OPEN FOR REVIEW"), with a button that turns on suggest-edits mode.  `DraftBar.vue` / `src/lib/draftNotice.js`.  Bars above the header stack through `src/composables/useSiteBars.js` (draft, then suggest-edits), which owns `--site-bar-height`; a new bar joins that stack rather than setting the variable itself
- **Base + layer**: `config/` is the generic base; a school's changes live in `layers/<name>/` (only what differs), merged at build — map keys merge, list entries merge by identity (slug/id/term, service@tier for mappings), `_remove`/`_replace` directives.  Active layer: `ORDP_LAYER`, else `.ordp-layer`, else `northwinds`.  See `docs/ADMIN-GUIDE/LAYERS.md`
- **Write the base generically**: no Northwinds (or its fictional vendors) in `config/` — that's the Northwinds layer's job.  `tests/layers.test.js` enforces it.  Base contacts use `example.edu`
- **YAML → JSON build step**: Config files (base + layer) compile to `public/config.json`
- **Handlebars for DMP**: Templates in `config/dmp-templates/` and `config/export-templates/`
- **Caddy reverse proxy**: Serves the SPA + proxies feedback API

### Tech Stack

- Vue 3 with Composition API (`<script setup>`)
- Vite 6.x
- Pinia 3.x for state
- Tailwind CSS v4 (CSS-first config)
- Handlebars.js for DMP templates
- marked for Markdown rendering

## File Structure

```
config/                      # The BASE: generic defaults upstream ships (no institution named; catalogs empty)
  meta.yaml                  # Institution info, feature flags, schema_version
  tiers.yaml                 # Data security tiers (L1-L4)
  categories.yaml            # Service categories + comparison features
  services.yaml              # Service definitions with pricing
  bundles.yaml               # Pre-configured service bundles
  mappings.yaml              # Tier-to-service availability matrix
  acronyms.yaml              # Terminology for auto-annotation
  calculators.yaml           # Help Me Estimate calculator config
  help.yaml                  # Contact info, escape hatch config
  help-videos.yaml           # Embedded help video configuration
  tier-questionnaire.yaml    # Data classification decision tree
  tier-workflow.yaml         # L3/L4 approval process details
  retention.yaml             # Data retention requirements
  software.yaml              # Licensed software catalog
  explainers.yaml            # Concept explainers (modals + just-in-time nudges)
  legal.yaml                 # Terms text: footer fine print, DMP legal framing
  navigation.yaml            # Header menus: groups, entries, blurbs, lead cards
  service-families.yaml      # Services that are choices within one offering (base ships none)
  cloud-prices.yaml          # Public cloud list prices, compared with services a campus runs
  dmp-templates/             # Handlebars templates for DMP output (base ships none; per-service, in a layer)
  export-templates/          # Handlebars templates for slate/export
  ai-guidance/               # AI applet configs + catalog.yaml (the /ai guide list, shared with the header menu)
  clinical/                  # Clinical track configs (HIPAA, IRB, etc.)

layers/                      # School layers laid over the base at build (scripts/lib/layers.js)
  northwinds/                # The demo university: catalogs, contacts, branding — the reference layer
    reviewed.yaml            # Review ledger: which base version each unit was last reviewed at

src/
  ai-guidance/               # AI guidance applet system
    applets/                 # Individual guidance applet components
    components/              # Shared AI guidance UI components
    stores/                  # AI guidance state management
    views/                   # AI guidance page views
  components/
    wizard/       # Step components (Welcome through Results, Consultation branch) + CompareModal
    acronyms/     # Terminology tooltip/modal (AnnotatedText, AnnotatedHtml, TermTooltip)
    estimate/     # 14 Help Me Estimate calculators (genomics, ML, imaging, etc.), registry.js (id → component),
                  #   CalculatorPicker (opens them from the wizard's Estimate step)
    explore/      # Questionnaire helpers (DataIdentificationFlow, QuestionnairePathViewer, QuestionHelpDialog)
    explainers/   # Concept explainer modal + just-in-time nudge
    feedback/     # PageFeedback widget
    slate/        # Export modal + slate footer
    plans/        # Saved plans: PlanList (home page), SavePlanPanel (Get Help)
    services/     # ServiceDetailModal (details from the services page and the wizard: price, family options, tier terms, KB link)
                  #   + RateSizer (Estimate step: budget a pass-through cloud service from $/hr)
    edits/        # Suggest-edits mode: EditLayer (yellow bar + click picker), EditDialog, EditPanel (the list + the file)
    workbench/    # IT Workbench (login, dashboard, plan review — checks come from src/lib/planReview.js)
    layout/       # Header, footer, layouts (Planner/Guidance/Bare), welcome banner, draft notice bar, Get Help modal, progress bar
      nav/        # Header menus: HeaderNav (desktop panels), MobileNavSheet, lead cards (config from navigation.yaml)
  composables/    # Reusable logic (useWizard, useDMPGenerator, useExport, usePdfExport, etc.)
  stores/         # Pinia stores (configStore, sessionStore, preferencesStore, slateStore, workbenchStore, editsStore, draftsStore)
  lib/            # Pure logic (pricing, llmPricing, tierChange, handlebars helpers, classifyTier, classificationFlags, dataCheckQuestions, workflowSteps, aiDisclosure, navigation, serviceInfo, serviceFamilies, startingPoint, planReview, appletNext, configEdits, draftNotice, planFile, helpContact, calculatorTargets)
  router/         # Vue Router config (planner.routes.js, guidance.routes.js)
  views/          # Routed pages (WizardView, WorkbenchPage, AboutAIPage, ServiceMatrix, Glossary,
                  #   TierQuestionnaire, SoftwareCatalog, CalculatorBrowser)

services/
  feedback-api/              # Node.js feedback collection microservice

public/
  config.json                # Built from YAML (don't edit directly)
  custom/                    # Institution custom assets
  images/                    # Static images

Dockerfile / docker-compose.yml    # Production Docker deployment
Dockerfile.dev / docker-compose.dev.yml  # Development Docker setup
Caddyfile / Caddyfile.dev         # Caddy reverse proxy config

docs/
  ADMIN-GUIDE/               # Configuration & customization guides
    README.md                # Index - start here for admin docs
    QUICKSTART.md            # 15-minute fork-and-own setup
    CUSTOMIZE.md             # Complete config reference
    VALIDATION.md            # Troubleshooting config errors
    CALCULATOR-DEVELOPMENT.md # Building custom estimators
    DOCKER.md                # Docker deployment guide
    UPGRADING.md             # Version migration guide
    SUGGEST-EDITS.md         # Click-to-suggest changes: how reviewers send edits, the file format
    examples/                # Example configs
  ARCHITECTURE.md            # Technical overview
  USERGUIDE.md               # End-user documentation
  V2-PLANNING.md             # Future roadmap
  (many additional design docs — see docs/ directory)

planning/                    # Early specs and concept graph schema drafts
```

## Common Tasks

> **Full documentation:** See `docs/ADMIN-GUIDE/` for comprehensive guides.
> Start with `QUICKSTART.md` for new setups, `CUSTOMIZE.md` for full reference.

### Adding a new service (to the demo)
1. Add to `layers/northwinds/services.yaml` (the base ships no services)
2. Add tier mappings in `layers/northwinds/mappings.yaml`
3. Add comparison features (if applicable) - values are `full`, `partial`, or `none`
4. Create DMP template(s) in `layers/northwinds/dmp-templates/`
5. Run `npm run build:config` to validate

### Adding terminology
1. Generic term → `config/acronyms.yaml`; Northwinds-specific → `layers/northwinds/acronyms.yaml`
2. Terms are auto-annotated throughout the app

### Changing the base (config/)
1. Keep it generic — an institution-specific value goes in the Northwinds layer instead
2. `npm run review:upstream` shows how the change lands on Northwinds (new / under its override / flowing in); re-check anything under an override
3. Commit the base change, **then** `npm run review:upstream -- --accept` and commit `layers/northwinds/reviewed.yaml` (same push).  Accepting before the base change is committed records a commit that lacks it, which skews later "was" diffs.  This is the update workflow every school runs, dogfooded
4. Northwinds is `review: enforce` (`layers/northwinds/layer.yaml`): **CI's `build:config` fails** if the ledger isn't current with the base — even for changes Northwinds uses as shipped.  Locally it only warns

### Applying a reviewer's suggested edits
1. `npm run apply-edits -- <file.json> --dry-run`, then without `--dry-run`
2. Read `git diff` (each change should be the one value), make the listed page-text changes by hand, commit with the message it prints

### Building custom calculators
See `docs/ADMIN-GUIDE/CALCULATOR-DEVELOPMENT.md` for the component interface.

### Modifying the wizard flow
- Steps defined in `src/composables/useWizard.js`
- Step components in `src/components/wizard/`

### Testing config changes
```bash
npm run build:config  # Merges base + layer, validates, builds (ORDP_LAYER=none: base alone)
npm run dev           # Start dev server on port 4000
```

### Troubleshooting config errors
See `docs/ADMIN-GUIDE/VALIDATION.md` for common errors and fixes.

## Current State (V1.0 — polishing)

### Implemented
- **Wizard flow** — 8 steps: Welcome, TierSelect, GrantPeriod, Retention (only when the tier sets `retention_questions_required`), ServiceSelect, Software, Estimate, Results; restricted tiers short-circuit to Welcome → TierSelect → Consultation. Plus CompareModal
- **Cost calculation** with subsidies and grant period support
- **DMP generation** with Handlebars templates + export/PDF export
- **Bundles** for quick service selection
- **Saved plans** — every plan is kept in the browser under its `session.id` (`draftsStore`), listed under "Your plans" on the home page, and moves between computers as a plan file.  `src/lib/planFile.js` rebuilds an imported file field by field; a new session field must be added there or it's lost on import
- **Get Help contacts are live** (`src/lib/helpContact.js`), except on a demo site (`meta.demo_site`, on for Northwinds), where they describe what they would do
- **14 Help Me Estimate calculators** — genomics storage + pipelines, simulations, ML training/inference, medical imaging, microscopy, GPU simulation, video, photography, statistics, documents, batch processing, LLM API
- **Terminology annotation** — AnnotatedText, AnnotatedHtml, TermTooltip auto-annotate terms from `acronyms.yaml`
- **Explore pages** — ServiceMatrix, Glossary, TierQuestionnaire, DataIdentificationFlow, SoftwareCatalog, QuestionnairePathViewer, CalculatorBrowser
- **IT Workbench** — staff import a researcher's exported plan; the review screen checks it against the catalog (tier fit, retired services, moved prices, the tier's approval path), takes per-service calls and notes, and writes the reply as email text.  Sample plan button for demos.  Single browser, courtesy password (not security); planner-side import of a reviewed file still doesn't exist
- **AI guidance applets** + clinical guidance tracks (HIPAA, IRB, de-identification); `/ai` Data Check has an export-control FRE off-ramp (flow data in `src/lib/dataCheckQuestions.js`)
- **Feedback collection** — PageFeedback widget + Node.js API backend
- **Questionnaire history** tracking
- **Docker deployment** — production and dev configs with Caddy reverse proxy
- **Woodpecker CI** — builds + pushes app and feedback-api images; auto-deploys staging on main, production on tag
- **About AI page** — transparency about AI usage in the tool

### Designed (docs exist, code pending)
- Folder sync for saved plans (`docs/MULTI-SESSION.md`) — V1.2
- Talk to a Human escape hatch (`docs/TALK-TO-HUMAN.md`) — the floating Get Help modal ships (FAQ, office hours, contextual help from `help.yaml`, live contact links, save panel); shareable links, auto-prompt and help videos aren't built
- Tier workflow steps (`tier-workflow.yaml`) — compiled into config and gated by `src/lib/workflowSteps.js` (`show_if`/`skip_if`), but no UI renders them yet
- Post-wizard onboarding (`docs/POST-WIZARD-ONBOARDING.md`)
- Policy concept graph (`docs/CONCEPT-GRAPH.md`) — V1.3

### Tests
- Vitest unit suite in `tests/` (`npm test`) — tier classification, classification flags, cost math + F&A exemption + BYOL licence cost + archive horizon, wizard navigation + tier-change pruning, slate/Results budget agreement (archive, subsidy, F&A, software), LLM processing options + model-list hygiene, export/DMP template rendering, calculator targets (which service, which calculators a service offers, a job's total spread to a monthly figure), AI applet next-routes, config validation, skin contrast, AI disclosure, DataCheck FRE flow + workflow step gating, every path through every `/ai` decision flow (`tests/decisionFlows.test.js`, walker in `src/lib/decisionFlowPaths.js`, flow data in `src/lib/flows/`), AI guide review dates (`tests/guideReviews.test.js`; `build:config` warns, never fails, on guides past `review_window_months` in `config/ai-guidance/catalog.yaml`), header navigation (routes, icons, lead-card logic, the home page's column rule), the draft notice (off as shipped, wording, validation), service details (price wording, tier availability, compliance merge), the starting-point message on every output, service families (the options list, sizing from an hourly rate, validation), suggest-edits mode (naming a config value, finding it from clicked text, short matches needing company, the suggestions file, showing a switched-off AI section to reviewers), applying a suggestions file to a layer (one value changes and no other character does; new overrides; stale, flagged and page-text changes), the button under a finished AI guide, workbench plan checks + reply text + sample plan, config layers (merge rules, review units, base builds alone + names no Northwinds, layer:from-config round-trip), every script using only names it declares (`tests/undeclaredNames.test.js`: there is no linter, and v1.1.2 shipped a picker calling a helper a refactor had moved), saved plans (`tests/drafts.test.js`: isolation, two tabs, storage failure, plan-file round trip, hostile files) + Get Help links, persona-session harness
- CI runs the suite first (`.woodpecker/build.yml` `test` step: `npm ci`, `build:config`, `npm test`); a failure blocks the image push and the deploy
- Monthly, by hand (not CI): `scripts/llm-price-check.mjs`, `scripts/cloud-price-check.mjs` and `npm run link-check`, see `docs/ADMIN-GUIDE/MONTHLY-CHECKS.md`
- No end-to-end suite; Playwright persona-session specs (`tests/persona-sessions/*.spec.mjs`, driven by `npm run persona-session`) run browser sessions against a live target

### Config
19 YAML config files + 4 subdirectories in `config/` (the generic base), with the "Northwinds University" demo as `layers/northwinds/`.
