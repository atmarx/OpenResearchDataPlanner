# Cost & Value Model — Master Plan

**Status:** Designed in full (xram + marco-delavigne, June 2026). **Ready to build.**
This is the executable plan for the next build phase. It incorporates and supersedes
`CLOUD-EQUIVALENT-VALUE.md` (the original cloud-value feature spec, now Part A1 here).

**The thesis** — the through-line of every decision below, and the *opening line* of the
published Northwinds governance docs (not "here are our rates," but this):

> Research data infrastructure that **supports and illuminates** instead of
> **penalizes and frustrates.** Every decision in this plan is that one conviction
> wearing a different hat. The numbers are just the evidence.

This started as "the SSR page transitions feel wonky → let's go back to basics." The
back-to-basics on the app's structure turned out to be the same act as back-to-basics on
how we treat researchers — the file structure *is* the path we want them to walk.
**Northwinds is the idealized proof-of-concept institution; the real institution is the
point.** Build the ideal so there's something real to drag the institution toward.

---

## The Value Model (the spine)

Two halves, mirror-imaged:

- **Cloud: price = value.** Pass-through, no markup. What you pay is what it's worth —
  the cost column and the value column are the same number. No institutional subsidy hides
  underneath, so there is no value gap on cloud services.
- **On-prem: price = the defensible cost to sustain the system** (hardware, power, **and
  FTE**) — a real, federally-defensible cost-recovery rate, not a subsidized fiction. The
  **value** is the *compliant*-cloud-equivalent, which sits higher. **The gap between them
  = demonstrable institutional value-add** — the cost-share a PI writes into a budget
  justification.

Because the on-prem number is *fully costed* (staff, power, amortization), nobody can
accuse it of being lowballed to win the comparison. "Here's our honest, FTE-inclusive
cost, and it *still* undercuts compliant cloud 3–20×" is the strongest, most defensible
version of the claim.

---

## Part A — ORDP (the planner) build

### A1. Cloud-equivalent value engine + surfaces

> **Part built 2026-12-22, with four changes.  Where this section disagrees, the build wins.**
> - **No dollar figure in anything a researcher submits.**  Surface (3) below, and the
>   "cost-share a PI writes into a budget justification" above, are out.  NSF prohibits
>   voluntary committed cost sharing unless the solicitation requires it (PAPPG 24-1,
>   II.D.2.f(xii)), and says campus resources belong in Facilities, Equipment and Other
>   Resources, in words, with no "quantifiable financial information" (II.D.2.g).
> - **Prices re-sourced; the table below is the June one.**  The A100 is now $1.74–3.67 per
>   GPU-hr (AWS had cut its price), so the gap is about 5–18×.  CPU is $0.02–0.06 per
>   **whole core** (June's figure was per vCPU, which is often half a core); parity holds.
>   Current figures: `config/cloud-prices.yaml`.
> - **The prices live in one base file**, not in each service, so every school shares them.
> - **The free tier is compared with spot prices**, because its jobs can be preempted.
>
> Built: the engine (`src/lib/cloudValue.js`) and the service Details window.  Not built: the
> slate total, surface (2).

Show, beside the researcher's cost, what the equivalent **compliant** cloud service would
cost — turning "$0 / free tier" into "$0, valued at ~$35/mo." Hard rule: apples-to-apples
**with compliance** (BAA/DUA, isolated tenancy, encryption). No non-compliant consumer
prices ("no Vercel").

**The researched gap (2026, verified — see sources in the board record / commit history):**

| Resource | On-prem rate | Compliant cloud equivalent | Gap |
|---|---|---|---|
| Warm storage (Ceph / NorthStar / NWFiles) | $3.00–4.00 / TB-mo | **$12.50–13.00 / TB-mo** (S3 Standard-IA $0.0125/GB; Azure Blob Cool $0.013/GB) | ~3–4× |
| CPU (HPC SU = core-hr) | $0.04–0.08 / core-hr | **~$0.04–0.05 / vCPU-hr** (general/HPC-class on-demand) | ~parity |
| A100 GPU-hr | $0.20–0.35 / GPU-hr | **$3.67–4.10 / GPU-hr** (Azure NC24ads_A100 $3.67/hr; AWS p4d $32.77/hr ÷ 8 = $4.10) | ~10–20× |
| H100/H200 (K8s beta, $0) | $0 | $6.88 (AWS p5) – $12.29 (Azure ND-H100) / GPU-hr | priced per namespace — value qualitatively |

The honest story: **storage ~3–4×, CPU ~parity, GPU ~10–20×.** The CPU-parity row is a
*feature* — admitting we're not cheaper on everything is what makes the 14× GPU claim
trustworthy (the Bramford trust-gap lesson).

**Price anchor (decided):** show a **range, reserved → on-demand**, with the
**AWS / Azure / GCP** provider spread living *inside* that range.
- On-demand A100 ≈ $3.67–4.10/GPU-hr (~10–20× gap); 1-yr reserved/committed ≈ $2.20–2.75
  (~6–14× gap). The "reserved" floor is a **financial** construct (prepay discount), **not
  a capacity reservation** — that distinction is itself a teaching moment (see primer A4).
- All three are **price references only**: generic hyperscalers whose public list prices
  anchor the range (a third independent provider kills the "cherry-picked" critique). **None
  is a provisionable service in the catalog.** Northwinds buys its cloud from StratusQuo, and
  is quite pleased with the service.

**Engine:** `computeCloudValue(service, quantity)` in `src/lib/pricing.js`, beside
`computeServiceCost`. Returns per-provider monthly + a `{ low, high }` range. Value scales
with the researcher's **full** quantity (no institutional free tier exists in the cloud).
Unit-test in `tests/serviceCost.test.js` against the real YAML.

**Config schema** (per on-prem service, in `config/services.yaml`):
```yaml
cloud_equivalent:
  unit: GB-month
  pricing: { low_basis: "1-yr reserved/committed", high_basis: "on-demand list" }
  providers:
    - { name: AWS,   low: 0.0080, high: 0.0125, basis: "S3 Std-IA + BAA, us-east-1" }
    - { name: Azure, low: 0.0090, high: 0.0130, basis: "Blob Cool + BAA" }
    - { name: GCP,   low: 0.0085, high: 0.0120, basis: "Nearline + BAA (reference)" }
  as_of: "2026-06"
```

**Surfaces:** (1) Service matrix per-service "Cloud value ~$X–Y/mo," loudest on free tiers;
(2) Slate total "Your cost $X/yr · Cloud-equivalent ~$Y/yr · **Institution covers ~$Z/yr**";
(3) DMP / budget export "Institutional infrastructure contribution: ~$Y/yr (compliant
cloud-equivalent)" ← the grant-justification payoff.

### A2. `cost_basis` schema (mirror of `cloud_equivalent`)

On-prem prices stop being bare numbers — each carries its documented, versioned derivation
(the defensible cost) **and** its approval provenance. Fields separate
**category / vendor / sourced-basis** so brand-swaps are trivial (blank one field; price
and basis don't move).

```yaml
cost_basis:
  rate: 4.00              # $/unit (== the service's price)
  unit: TB-month
  derivation_ref: GOV-014 # → Northwinds research-data-governance record
  approval:
    proposed_by:  Research IT
    approved_by:  Research Accounting — <name>
    approved_on:  2026-06-xx
    effective:    FY27
    review_cycle: annual
    status:       draft | submitted | approved
```

**ORDP shows only `status: approved` rates as firm prices.** Anything else renders
"provisional — pending approval." Rationale: an unapproved rate can't go on a grant budget,
so presenting it as final would be lying to a PI.

### A3. Reorder — the ladder of resort

Make the planner *steer*, not stay neutral. Order (in `config/categories.yaml`; add a
`display_order` if needed):
1. **National access** (NSF ACCESS — free, national-scale) → **top.** Category already
   exists in `categories.yaml` (~line 114, "National Resources"); it just needs to float up
   (and likely needs services populated under it — verify).
2. **On-prem** (HPC, NorthStar, Ceph, NWFiles) → highlighted, the default.
3. **Commercial cloud** (StratusQuo, at Northwinds) → **bottom**, the fallback (high-tier without a BAA,
   burst, a specific managed service).
- **Storage-first defaulting:** "we buy all this storage — use it." On-prem storage is the
  default recommendation; cloud storage is the exception you reach for with a reason.

### A4. Cloud-concepts primer (woven in, not a course transplant)

A small home in the existing **guidance hub** (`src/router/guidance.routes.js`) + **just-in-
time links** from the surfaces. Link *out* to the institution's existing cloud course for
depth (xram to provide a copy) — don't re-teach it. Three short explainers:

1. **What you're actually paying for** — on-demand vs reserved-as-credit vs **capacity
   reservation** vs spot; the prepay-to-spend-down-a-grant play. → explains the cost range.
2. **On-prem vs cloud, honestly** — the gap table above, CPU-parity and all. → explains why
   the institution runs its own iron.
3. **Why off-prem data needs a BAA/DUA** — the most ORDP-shaped page. The one-model-two-
   contracts parable: the *same model weights*, offered by the lab that built them and
   through a hyperscaler's enterprise platform, but compliance is **who is contractually on the
   hook and where the data lives**, not what algorithm runs. **AND** the instrument is
   necessary-not-sufficient: a BAA/DUA is *permission to try*; compliant = defensible
   architecture + documented hardening + best-practices, **versioned as governance
   decisions** (cites Northwinds records). Generalizes to the entire tier system.

JIT links: the value number → "why a range? →"; the tier/BAA pill → "why does this need a
BAA? →". Nobody reads a guide; everybody clicks the question next to the confusing thing.

---

## Part B — Northwinds governance (the substrate)

ORDP shows the **what**; Northwinds governance documents the **why each rate is defensible**
and **who approved it.** ORDP's `cost_basis.derivation_ref` cites a real record here.

### B0. Repo facts
- **`/home/xram/Code/northwinds`** — git repo. **`research-data-governance/`** is already
  its own mkdocs site (`GOVERNANCE.md`, `index-docs.sh` → Qdrant, `.woodpecker/` → publish).
  We **extend** it, not scaffold from scratch. **Read its existing layout/conventions first.**
- **`/home/xram/Code/northwinds2`** — empty husk. **Ignore.**
- ORDP and Northwinds are **one universe** — the `faculty-staff-directory/` cast (Bramford,
  Frindt, Gobleson, Vex) are the same personas in ORDP's UX sessions. Northwinds = the
  published "university to go against"; real institutions fork it and *subtract* to their
  actual posture.

### B1. Cost-basis records (one per system) — "show the calculations"
Each system gets a versioned record showing the worked derivation + the approval block.
Records **reference records** (backup pools are their own records; storage/compute draw a
conservative incremental slice). See the sketches in "Records captured so far" below.

### B2. The calculator (tooling decision: text-native)
- **NOT a binary spreadsheet** (won't diff/grep/index to Qdrant — breaks the versioned-
  governance model). For finance, *export* a CSV from the text; never the reverse.
- **Now / quick-and-dirty:** shown-work markdown right in the governance doc. Round down by
  hand. Zero tooling.
- **When it scales:** per-system **YAML inputs** ("cells") + one ~30-line **Python**
  calculator that enforces the rules once (round down, exclude NSF capital, pull backups'
  incremental share) and emits the $/unit rate + the governance markdown + the ORDP
  `cost_basis` value.
- **Scratchpad:** a Jupyter notebook that `import`s the same calculator — exploring and
  publishing share one function so they can't drift.

### B3. Approval workflow
Governance repo *is* the approval pipeline: IT drafts the defensible basis → Research
Accounting reviews & approves *in the same versioned system* → ORDP consumes only approved
rates. End to end, auditable. (Research accounting's mandate: "you can't set prices for
anything that isn't defensible — and we approve it." This plan is their dream packet.)

### B4. Brand handling (for the published reference)
Bright line that actually protects you: **public vs. negotiated pricing**, not the brand.
Public list/benchmark/co-op numbers (what we used) = publishable. A real *negotiated quote*
(an institution's actual contract price, often NDA'd) = genericize/soften. Three buckets:
- **OSS + academic infra → keep names:** Ceph, iRODS, BeeGFS, Kubernetes, Globus. (Crediting
  the sharing giants *is* the ethos.)
- **Public clouds → named only as price sources:** AWS, Azure, GCP appear in the cloud
  comparison as generic hyperscalers, where their public list prices *are* the comparison.
  Nowhere else, and never as Northwinds' provider.
- **Northwinds' own systems → never a real product name.** Northwinds is fiction: its cloud
  is StratusQuo, and its cloud-on-prem cluster is StratusQuo's **Settling Fog** (the vendor's
  cloud software on hardware the campus owns). Licence terms are told as StratusQuo's.
- **Commercial point-products → a generic name, and no vendor named even as an example:**
  "enterprise immutable / compliance-grade backup platform", "VM backup with cloud offload",
  "aftermarket hardware warranty". Zero pedagogical loss; nobody's rep has a reason to write.
  Can show *multiple* vendor inputs as a band (normalize for storage-included vs license-only;
  flag the security-suite premium). *Show the work* — the normalization mess is the narrative.
- (Editorial reasoning, not legal advice — a 5-min IP gut-check is cheap before publishing
  anything pointed.)

### B5. Docs-as-blog
The documentation has a narrative thread — it reads as a blog because it *shows the work* on
genuinely tangled things (the seams ARE the story; transparency is the plot). Open on the
thesis.

---

## The cost methodology (the rules every record obeys)

- **Round down. Always.** Conservative beats precise. A documented, downward hand-wave on
  shared-cost attribution is defensible; false precision is what fails an audit.
- **NSF/grant-funded capital is EXCLUDED.** You can't recover hardware taxpayers already
  bought (Uniform Guidance). You *can* charge maintenance, expected service, and attributable
  FTE. Document this loudly — it's a credibility line ("you're not paying for the array,
  you're paying to keep it alive").
- **Institution-funded capex → DEPRECIATE over useful life**, not lump-charged. Pick a
  generous life (round life up → charge down). Past its life → capital recovery = $0 (older
  iron is *cheaper* to charge for).
- **Shared-cost attribution:** conservative documented slice ("backup serves VMs+storage; we
  took a conservative storage share and rounded down").
- **Proportional share:** joint admin+research systems charge a **uniform $/unit** over total
  capacity; each tenant pays for its own usage. Research never subsidizes admin or vice versa.
  (Same open chargeback system bills admin too — usually deeply subsidized; IT's main budget
  isn't expected to recover 100%. Defensible cost is the ceiling; the charged rate sits at or
  below it.)
- **Records reference records:** backup pools are their own records; protected systems draw
  an incremental slice that *cites* the backup record.

---

## Records captured so far (the shape of the data we have)

> **No dollar figures or staff fractions here, on purpose.** This repo is public. The numbers
> behind each record (capex, licence quotes, staff time, loaded rates) live in the governance
> repo's cost-basis records (Part B1), where they go through approval. This section keeps what
> the plan needs: which costs each system carries, how they are shared, and how they compare
> with each other. Ratios are deliberately coarse. Catalog prices are published, so they stay.

**Storage / compute systems:**
- **NWFiles** — hands-on storage: about **twice Ceph's staff time** (OS patching,
  ACLs/folders, scripting, backup troubleshooting) · aftermarket array warranty · backup
  slice from the **enterprise backup platform** · joint admin+research (uniform $/TB,
  research pays research-TB share) · catalog price $3.00/TB-mo.
- **Ceph (HPC Storage)** — the **staffing baseline**, the least of any system here ("runs
  itself"; custom asks route to Research IT consultation, a *separate* service) · aftermarket
  warranty on 80-disk JBODs · **tape** backup slice · catalog price $4.00/TB-mo.
- **NorthStar (globus-storage)** — iRODS 5PB · catalog price $3.50/TB-mo · *staff/maintenance
  basis OPEN.*
- **Settling Fog** (StratusQuo's cloud software on a cluster Northwinds owns) —
  institution-funded capex (4 GPU nodes, RAM, NVMe, "a few years ago") · the heaviest
  staffing here, about **three times Ceph's** (sysadmin + user-facing VDI help) · licensing:
  the platform licence with maintenance (StratusQuo *waives* the per-core host fee for a
  campus that already holds its cloud agreement) **+** a GPU virtualisation licence (per
  connected user, pooled). The GPU licence is the larger of the two; together they run **a
  few percent of the capex per year** · shared research+admin (usage split) · hosts the
  **research VDI**.
- **Research VDI** — draws research-share of Settling Fog **+** research-share of the **VM
  backup** pool. Support-heavy (three times Ceph's staff time) precisely *because* humans use
  desktops — the honest contrast to headless Ceph.

**Backup pools (each its own record; never cross):**
- **Tape (LTO)** — capex a little larger than the Settling Fog cluster's, plus the same
  small staff share as Ceph (tape swaps). If institutional capex → depreciate over 5 years:
  depreciation is then about **two-thirds of the annual pool** and staff the other third.
  Covers **NorthStar + Ceph**. **Research-only (100%)** → splits across NorthStar+Ceph TB, no
  admin carve-out.
- **VM backup with cloud offload** (on-prem JBODs + cloud) — covers **Settling Fog VMs**.
  Shared research+admin. *Numbers OPEN.*
- **Enterprise immutable / compliance backup platform** — covers **NWFiles + the
  virtualisation estate**. By far the largest line: its defensible annual band runs roughly
  **four to eleven times the tape pool**, midpoint about seven times. Research's terminal
  slice is **thin** (small NWFiles footprint × research share) — the scary number lands
  mostly on admin/operational. **Caveat:** platforms of this kind meter on stored TB (BETB,
  post-dedup); the footprint behind the band is source TB (FETB) — footnote the conversion.
  EDU discounts are small (~7–15% co-op, and the research-network buying programs often
  don't carry this class of product); the real lever is volume (50%+). Confidence: medium on
  the total, high on the model.

---

## Open data cells (BLOCKED on xram — fill as they land, in the governance records)

- ⬜ **Settling Fog capex** — age vs. depreciation life (drives remaining capital recovery;
  may be ~$0 if past life).
- ⬜ **VM backup pool** — JBOD capex + cloud-offload opex.
- ⬜ **Tape capex** — institutional or grant-funded? (institutional → depreciate; grant →
  capital excluded, $0).
- ⬜ **Loaded staff rates** (the $ behind each staff share) + **capacities** (the per-unit
  denominators) for every system.
- ⬜ **NorthStar** staff/maintenance basis.
- ⬜ **Multi-vendor backup band** inputs (to generalize the "enterprise backup" $/TB).

---

## Execution checklist (suggested order)

**Capture (this handoff)**
- [x] Master plan written (this file)
- [ ] Board record posted to `#openresearchdataplanner` (backup continuity)

**ORDP — build (start here; most self-contained, everything leans on it)**
- [x] A1 engine (`src/lib/cloudValue.js`), `config/cloud-prices.yaml`, tests, price checker
- [x] A1 surface: service Details window
- [ ] A1 surface: slate total (the DMP/budget export line is dropped, see A1)
- [ ] A2 `cost_basis` schema + `status:approved`-only gating in the planner
- [ ] A3 reorder `config/categories.yaml` (National → on-prem → cloud; storage-first; verify
  National Resources is populated)
- [ ] A4 primer: 3 explainers in the guidance hub + JIT links

**Northwinds governance — build (substrate)**
- [ ] Read `northwinds/research-data-governance` layout; match conventions
- [ ] Cost-basis record per system + 3 backup pools (brands genericized per B4)
- [ ] The calculator (YAML inputs → Python → markdown + ORDP rates); notebook scratchpad
- [ ] Approval metadata on every record; docs open on the thesis

---

## Key locations & commands

**ORDP** (`/home/xram/Code/OpenResearchDataPlanner`)
- Config: `config/services.yaml`, `config/categories.yaml` (→ generated to `public/config.json`
  by `scripts/build-config.js`)
- Engine: `src/lib/pricing.js` (`computeServiceCost`; add `computeCloudValue`)
- Surfaces: `src/views/ServiceMatrix.vue`, `src/components/slate/SlateFooter.vue`,
  `src/composables/useDMPGenerator.js`, `src/components/wizard/ResultsStep.vue`
- Primer: `src/router/guidance.routes.js` (guidance hub)
- Build: `npm run build` · Test: `npm test` (vitest, 49 passing) · Preview `:4173` · Dev `:4000`
- Git: **`origin`** (Gitea → Woodpecker deploy) + **`github`** (mirror). **Push `origin main`
  to deploy.**

**Northwinds governance** (`/home/xram/Code/northwinds/research-data-governance`)
- mkdocs site · `index-docs.sh` → Qdrant · `.woodpecker/` → publish · edited in Obsidian

---

*Already shipped this initiative (do not redo): SPA refactor (prior session); redundant
"Review Slate" floating panel removed from `ServiceMatrix.vue` (this session).*
