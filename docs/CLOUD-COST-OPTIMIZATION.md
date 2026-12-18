# Optimizing Cloud Costs — the Per-Platform Levers (AWS · Azure · GCP)

*The companion to [Understanding Cloud Costs](./CLOUD-CONCEPTS-PRIMER.md): once you know the meter runs, here's how to slow it down — the same handful of levers, in each cloud's own vocabulary.*

---

> **For the build owner / a forking institution.** This module targets the big three —
> **AWS, Azure, GCP** — because that's where most research clouds land. Each platform's
> section is **self-contained: delete the ones you don't offer, add your own.** The
> *concepts* (the next section) are universal and durable; the per-platform *names and
> numbers* drift fast — every figure here is `as_of 2026` and flagged where it's volatile.
> **Teach the concepts; re-pull the prices from the live vendor page at proposal time.**
> Destined for the guidance hub as the optimization sub-page under the cloud-costs primer.

---

## First — the distinction that saves the most money

Almost every "reserved" mistake in research computing comes from conflating two things
the clouds deliberately keep separate:

> **Financial commitment = a billing discount.** You promise one to three years of spend
> (or a $/hour rate), and you get a lower price. It does **not** guarantee the hardware is
> free when you ask for it. *A gym membership: cheaper per visit, no promised treadmill.*
>
> **Capacity reservation = a hardware guarantee.** You reserve physical capacity in a
> zone and pay for it **whether or not you run anything** — and by itself it carries **no
> discount**. *A reserved parking spot: yours whether you drive or bike.*

In every cloud these are **separate products that stack** — you buy the reservation for the
guarantee and the commitment for the discount. Most people asking for "reserved" want the
membership, not the parking spot.

| | Financial (discount, no capacity) | Capacity (capacity, no discount) | Both in one product |
|---|---|---|---|
| **AWS** | Savings Plans; Regional RIs | On-Demand Capacity Reservation | **Zonal RI** (the one exception) |
| **Azure** | Reservations; Savings Plan for Compute | On-Demand Capacity Reservation | — (stack the two) |
| **GCP** | Committed Use Discounts | Compute Engine reservation | — (stack the two) |

Everything below is a variation on six levers: **commit, interrupt, tier, egress, idle,
reserve.** Learn them once here; the per-platform sections are just each cloud's dialect.

**The six levers, in one breath:**

1. **Commit** — prepay a steady baseline for 30–70% off.
2. **Interrupt** — run interruptible work on spot/preemptible for up to ~90% off.
3. **Tier** — move cold data down the storage tiers automatically.
4. **Egress** — budget the toll to get data *out*, and chase the research-network waiver.
5. **Idle** — turn off what you're not using, and know that "off" is rarely $0.
6. **Reserve** — guarantee scarce capacity (GPUs) separately from the discount.

---

## AWS

**Commit.** Two families of *financial* commitment. **Savings Plans** — Compute SP (most
flexible, covers Fargate + Lambda, up to ~66% off), EC2 Instance SP (family-locked, up to
~72%). **Reserved Instances** — Standard (up to ~72%), Convertible (exchangeable, up to
~66%). 1- or 3-year, No/Partial/All-Upfront. AWS states plainly that *Savings Plans do not
reserve capacity*, and a **Regional RI does not reserve capacity** while a **Zonal RI does**
— the one product that is both discount and guarantee.

**Interrupt.** **Spot** — up to ~90% off (a 50–90% working range), with a **2-minute
interruption notice** (and an earlier rebalance-recommendation signal). Note: the old
defined-duration "Spot blocks" were **retired in 2022** — there is no guaranteed-runtime
spot anymore.

**Tier.** **S3** — Standard → Standard-IA / One Zone-IA (30-day minimum) → **Intelligent-
Tiering** (auto-moves objects, *no retrieval fees*, small per-object monitoring charge) →
Glacier Instant (ms, 90-day min) → Glacier Flexible (minutes-to-hours retrieval) → Glacier
Deep Archive (180-day min, ~12–48 hr retrieval). Use S3 **Lifecycle** rules to transition by
age. Watch the minimum-duration charges and per-GB retrieval fees.

**Egress.** First **100 GB/month free**, then roughly **$0.09/GB tapering toward ~$0.05** at
volume *(the tier **structure** is confirmed on AWS pages, but the exact figures here came
from a secondary source because AWS's pricing pages render in JavaScript — re-pull the live
number before quoting it)*. **Free egress when you leave AWS** (via Support, 90-day window).
**Research egress waiver: up to 15% of the monthly bill** for institutions routing >80% of
egress over Internet2/CENIC/ESnet.

**Idle.** "Stopped ≠ $0": a stopped EC2 instance still bills its EBS volumes and snapshots,
and since **Feb 2024 all public IPv4 addresses cost ~$0.005/IP/hr** (not just idle ones) —
plus NAT gateways and idle load balancers. Use Instance Scheduler for business-hours-only
fleets; Karpenter for consolidation and scale-to-zero.

**Reserve (incl. GPUs).** **On-Demand Capacity Reservation** holds capacity at on-demand
rates (no discount) — stack a Savings Plan or RI on top for the price break. The research-
shaped option: **EC2 Capacity Blocks for ML** — reserve a GPU block (P5/P6, Trainium) for a
defined future window, the cloud analog of booking beam time. **SageMaker HyperPod** training
plans are the managed sibling.

> **AWS programs.** AWS Cloud Credit for Research (rolling — but **as of Feb 2026, Free-Tier
> accounts are no longer eligible**), AWS Educate/Academy, Internet2 NET+ procurement, the
> 15% research egress waiver, and Capacity Blocks / ParallelCluster for HPC.

---

## Azure

**Commit.** **Reservations** — VM-size + region locked, 1/3-year, ~36–72% off. **Savings
Plan for Compute** — an hourly-spend commitment that auto-applies across compute, ~11–65%.
**Azure Hybrid Benefit** is a separate lever (bring your own Windows/SQL licenses with
Software Assurance for the base rate). Reservations *don't guarantee capacity*.

> **⚠ Dated change — July 1, 2026:** Microsoft **discontinued new purchases and renewals of
> Reservations for legacy VM series** (Av2, Dv2/Dv3, Ev3, F/Fs, G, Ls…). Existing reservations
> run to term; newer generations (Dv5/Ev5…) are still reservable. Steer new commitments to a
> **Savings Plan** or a current-gen SKU.

**Interrupt.** **Spot VMs** — up to ~90% off, no SLA, **~30-second** eviction notice via
Scheduled Events. Two knobs: eviction *type* (capacity-only vs price-or-capacity) and *policy*
(deallocate vs delete). Capacity Reservations don't support Spot.

**Tier.** **Blob** — Hot → Cool (30-day min) → Cold (90-day min) → **Archive** (180-day min,
**offline** — needs rehydration, *up to ~15 hours*). Storage cost drops and transaction cost
rises as tiers cool. *(A newer "Smart tier" is appearing in the docs — verify its GA status
before relying on it.)*

**Egress.** First **100 GB/month free**, then ~$0.087 tapering to ~$0.05/GB. **Free egress
when you leave Azure** (~60-day window). **As of June 2024, cross-availability-zone transfer
within a region is free.** *A research egress waiver equivalent to AWS/GCP's 15% is **not
confirmed** for Azure — check with your account team.*

**Idle.** **The signature Azure trap**: a VM shown as **"Stopped" still bills compute** —
only **"Stopped (deallocated)"** (portal *Stop*, or `az vm deallocate`) stops the meter. Even
deallocated, disks and static IPs bill. Use VM auto-shutdown, Start/Stop VMs v2, and AKS
user-pool scale-to-zero (system pools stay ≥1).

**Reserve (incl. GPUs).** **On-Demand Capacity Reservation** is SLA-backed capacity billed at
PAYG, **combinable** with a Reservation/Savings Plan that zeroes out the PAYG charge. *Gotcha:
the top training GPUs (ND-series, NCads H100 v5) are **excluded** from Capacity Reservation —
those go through quota + your account team. Azure has **no confirmed self-serve "ML capacity
block"** equivalent yet.*

> **Azure programs.** The classic "Azure for Research" grants appear defunct; current avenues
> are **AFMR** (Accelerating Foundation Models Research, ~$20K credits — evolving, verify the
> current name), **NAIRR** Azure credits, Azure for Students, and EES/nonprofit pricing. GPU
> capacity typically routes through AFMR/NAIRR or the account team.

---

## GCP

**Commit.** **Committed Use Discounts (CUDs)** — resource-based (vCPU/memory in a region, up
to ~55%, ~70% on memory-optimized) or spend-based/Flexible ($/hr, ~28% at 1-yr / ~46% at
3-yr). Both are billing-only, no capacity. **Sustained Use Discounts** apply *automatically*
with no commitment (up to ~30%) — **but only on legacy families (N1/N2/N2D/C2/M1/M2), not on
current-gen C3/C4/N4 or on accelerator GPUs.**

**Interrupt.** **Spot VMs** — up to ~91% off, **no maximum runtime**, ~30-second preemption
notice, no SLA. (The older **Preemptible** VMs still exist but carry a hard **24-hour** cap;
Spot is the successor.)

**Tier.** **Cloud Storage** — Standard → Nearline (30-day min) → Coldline (90-day) → Archive
(365-day). **The differentiator: every class is online / millisecond-latency, including
Archive — no rehydration step** (unlike AWS Glacier and Azure Archive, which are offline).
**Autoclass** auto-tiers per object. Cost lives in retrieval fees and minimum durations.

**Egress.** Premium tier ~$0.12 tapering to ~$0.08/GiB; **Standard tier** is cheaper (~$0.085)
with a larger free allowance. **Free exit** when you leave (Google was first to offer this,
Jan 2024). **Research waiver: up to 15% of monthly fees** for >80% routing over
Internet2/GÉANT/NRENs *(the current doc doesn't name ESnet — confirm if that's your path)*.

> **⚠ Dated change — May 1, 2026:** GCP's peering and CDN-interconnect egress **list prices
> roughly doubled.** If your architecture leans on peering egress, re-check the current rate.

**Idle.** Instance schedules, the Idle-VM recommender, GKE autoscaler + node auto-provisioning
(GPU pools to zero), and **Cloud Run scale-to-zero → genuinely $0**. "Stopped (TERMINATED) ≠
$0": disks and **reserved-but-unattached static IPs (~$0.01/hr)** keep billing.

**Reserve (incl. GPUs).** A **Compute Engine reservation** holds zonal capacity at on-demand
rates, combinable with a CUD. **Dynamic Workload Scheduler (DWS)** is GCP's capacity-block
answer: **Calendar mode** (reserve future GPU/TPU capacity, ~90 days out) and **Flex Start**
(queued, discounted, ~7-day max). *DWS terms are moving fast — verify before planning around
them.*

> **GCP programs.** Google Cloud research credits (Academic Research Grants, ~$5K commonly
> cited — verify), Google Cloud for Education, the 15% egress waiver, and **TPU Research Cloud
> (TRC)** — free/discounted TPUs for qualifying researchers.

---

## What's true across all three (foreground these)

- **"Stopped ≠ $0" is universal**, but each cloud words the trap differently. AWS: IPv4 +
  EBS + NAT + load balancers. **Azure: the "Stopped" vs "Stopped (deallocated)" distinction —
  the single most expensive misunderstanding in the fleet.** GCP: disks + reserved IPs. On any
  cloud, *deleting* is $0; *stopping* is a diet.
- **The research-network egress waiver converges on ~15%** (confirmed on AWS and GCP;
  unconfirmed on Azure), and all of them require routing the large majority of egress over
  research networks. This is a conversation for your networking team and your campus Internet2
  contact, not a checkbox — but it's real money on data-heavy projects.
- **The archive-latency fork is an architecture choice, not just a price choice.** AWS Glacier
  and Azure Archive are **offline** — retrieval takes hours and a rehydration step. **GCS
  Archive is online / millisecond.** If your compliance or workflow needs cold data back
  *fast*, that difference outranks the per-GB price.
- **GPU capacity is the fastest-drifting corner of all three.** AWS Capacity Blocks / HyperPod,
  GCP DWS, and Azure's quota-plus-account-team model are all new and changing quarterly. Treat
  any GPU-reservation detail here as *check-the-current-docs*, and route serious GPU asks
  through your research-computing team.

---

## Before any of this goes in front of a researcher

> **The durable half of this page is the concepts; the volatile half is every number.**
> Product *names* and *mechanics* change slowly — spot is spot, a commitment is a discount, a
> reservation is a guarantee. Dollar *figures*, discount *percentages*, and program *names*
> change constantly (this page already carries three dated 2026 changes and a handful of
> "verify" flags). Re-pull every figure from the live vendor pricing page at proposal time,
> and keep the `as_of` dates honest. A researcher who budgets on a stale rate gets a real
> surprise on a real invoice — the exact failure this whole module exists to prevent.

*Figures `as_of 2026`. Explicitly unverified at time of writing: Azure's research egress-waiver
participation, Azure's "Smart" storage tier GA status, and Azure's GPU-reservation product
naming. The AWS internet-egress per-GB figures should be re-pulled from the live pricing table
before quoting.*
