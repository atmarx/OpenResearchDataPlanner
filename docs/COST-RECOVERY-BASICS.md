# Cost Recovery Basics — the Federal Rules Every Institution Shares

*Why project-specific resources are a direct cost, what overhead actually covers, and the statute that makes it the same everywhere*

---

> **For the build owner / a forking institution.** This is the **universal** layer:
> the federal cost principles (2 CFR Part 200, the "Uniform Guidance") that every
> institution accepting federal research funding follows *identically*. It is written
> to be kept almost as-is when you fork the planner — the statute doesn't change
> between institutions. What *does* change — your negotiated rates, your approval
> chain, your service catalog — lives in **your own governance corpus**, which this
> page links out to (never forks). Destined for the guidance hub; the
> *"Why doesn't my overhead pay for this?"* just-in-time explainer
> (`config/explainers.yaml`) should point here for "the rules behind the rules."
> Source-first markdown; YAML/hub wiring to follow.

---

## Why you can trust the numbers this planner shows

Every price in this planner rests on the same foundation, and it isn't your
institution's preference or invention. It is **federal law** — the cost principles in
2 CFR Part 200, the Uniform Guidance — that *every* research institution taking
federal money follows the same way. When the planner says a resource is a direct cost
you budget on your award, or shows you a rate for on-prem storage, it is applying rules
your institution negotiated with the federal government and can be audited against.

This page is the universal floor. Your institution's *specific* rates, the offices that
approve them, and the worked derivations live in its governance corpus (linked
throughout). The rules below are the part that's the same at every research university
in the country.

---

## The one distinction that settles most arguments

Federal cost principles sort every cost into exactly two kinds, and the test is not how
advanced or expensive something is. It is whether the cost can be **pinned to one
project.**

- A **direct cost** can be identified specifically with one project "with relative ease
  and a high degree of accuracy" (2 CFR 200.413). Your dedicated storage volume, your
  GPU allocation, the postdoc on your award.
- An **indirect (F&A) cost** — "overhead" — is incurred "for common or joint
  objectives" and can't be traced to any one project (2 CFR 200.1; 200.414). The
  network, the buildings, the baseline storage every lab gets, the office that processes
  everyone's grants.

> **The surprise most people miss.** A specialized resource is direct-charged *because*
> it's identifiable to your project — and the very thing that makes it identifiable (it's
> *yours*, it serves *your* work) is exactly what disqualifies it from the shared overhead
> pool. Advanced isn't the trigger. **Pinnable is.**

---

## Why overhead *can't* cover your project-specific resource — even if we wanted it to

This is the conversation every research-computing office has had a hundred times: *"Isn't
that what my overhead is for?"* It deserves a real answer, and the real answer is stronger
than "you should pay for it." The institution is **not allowed** to move a project-specific
cost into overhead. Three federal rules forbid it:

1. **Allocability (2 CFR 200.405).** A cost may be charged to an award only in proportion
   to the benefit *that award* receives. Your 50 TB benefits your project. Bury it in the
   overhead rate and you've charged it to hundreds of projects that get no benefit from it —
   which the rule forbids.
2. **Consistency (2 CFR 200.403(d), 200.412).** A cost incurred for the same purpose in
   like circumstances must be treated the same way every time. It can't be a direct charge
   for one lab and overhead for another. Once specialized storage is defined as
   direct-charged, it's direct-charged for everyone.
3. **The redistribution nobody names.** If the institution *did* move your dedicated
   resource into overhead, the bill wouldn't vanish — it would land on **every other PI's
   grant** through their indirect rate. "Use my overhead" really means *"make my colleagues'
   sponsors help pay for my storage."* The direct charge is the *equitable* option: you pay
   for what only you use, the commons stays free to all.

> **The immovable version of the argument.** You don't pay for your project-specific
> resource because your institution is being stingy. You pay for it because federal law
> forbids the institution from charging it to anyone else. The cost-recovery rate is the
> *fairest* thing available to you — it's already below market (see below), and it keeps
> your colleagues' grants off the hook for your bill.

---

## What "overhead" actually is (it's a rate, not a fund)

The biggest misconception is that "my overhead" is an account with your name on it. It
isn't. Facilities & Administrative (F&A) recovery is a **percentage** the institution
negotiates with the federal government and applies across the *whole* research enterprise,
to reimburse itself for shared costs it already paid. When your grant pays F&A, that money
doesn't sit in a pool you can later spend — it reimburses the commons you're *already
using.* There's nothing to "draw down" for a new expense.

Under the hood, the rate is one division:

> **F&A rate = (indirect cost pool) ÷ (modified total direct cost base)**

- The **pool** has two halves: **Facilities** (building and equipment depreciation,
  interest, operations & maintenance — power and cooling included) and **Administration**
  (central and departmental admin, sponsored-projects offices, library, student services).
  The administrative half is **capped at 26% of the base** and has been frozen there since
  1991 — which is why the facilities half carries every F&A negotiation (2 CFR 200
  Appendix III).
- The **base** is *modified* total direct cost — it deliberately excludes equipment,
  capital, patient-care charges, tuition, participant support, and the portion of each
  subaward over $50,000, so overhead isn't levied on costs that didn't generate
  proportional overhead (2 CFR 200.1).
- An organization without a negotiated rate may elect the **de minimis rate: 15% of
  modified total direct cost** (2 CFR 200.414(f)) — the floor the whole system assumes, and
  the rate many small subrecipients carry.

> **The 2024 figures moved.** The Uniform Guidance rewrite (effective Oct 1, 2024) raised
> the de minimis rate 10% → 15%, the subaward MTDC exclusion $25K → $50K, and the equipment
> capitalization threshold $5K → $10K. Anything built on the old numbers is out of date.

*Your institution's full derivation — how its specific rate is built, pool by pool — is in
its governance corpus. This is the shape; that's the arithmetic.*

---

## We charge the cost — not the market value

When this planner shows a price for institutional (on-prem) infrastructure, that price is
the institution's **defensible cost to run the service**: depreciation on institution-funded
hardware, maintenance, the staff fraction that keeps it alive, backup. Not a markup, not a
margin.

> **Cost, not value — the bright line.** A federal service center (recharge center) may
> only recover its **cost**, never the market value of what it provides (2 CFR 200.468).
> Charging toward the commercial-cloud price would be over-recovery — returned to the
> government, full stop. It also can't recover anything the F&A rate *already* recovers
> (power, space, admin), or the government pays for it twice.

That's why the planner shows **two** numbers on institutional services: the **cost** you
actually pay, and — beside it, never as the price — the **compliant-cloud-equivalent** as
*illustrative value*, so you can see what the institution is absorbing. The value number is
for your resources narrative and your own ROI; it is **not** a figure you charge, and not a
committed cost-share dollar unless your grants office deliberately commits it at your
institution's actual cost (2 CFR 200.306).

---

## What's universal here, and what's yours

> **Forking this planner?** Everything on this page is federal statute — keep it. The
> pieces that are *yours* live in your governance corpus and swap in cleanly:
>
> | Universal (this page — keep as-is) | Institution-specific (your corpus) |
> |---|---|
> | Direct vs indirect; allocability; consistency | Which services you offer, and at what tier |
> | What F&A is; the pools; the 26% cap; MTDC; de minimis | **Your negotiated F&A rate**, in your rate agreement |
> | Cost-not-value; no over-recovery; no double-recovery | **Your recharge rates** and their worked derivations |
> | The statute and its citations | Your approval chain and who signs |

The law is the same everywhere; the numbers are yours. This page is the "we did our
homework" layer — proof that the planner's cost model rests on the same rules an auditor
would apply — and it points to your institution's corpus for the applied, approved specifics.

---

## References

All figures reflect the 2024 revision of 2 CFR Part 200 (OMB final rule, effective October
1, 2024). Regulations get renumbered and re-priced; confirm against the current eCFR at the
time of use.

- **2 CFR 200.1** — definitions: *Direct costs*, *Indirect (F&A) costs*, *Modified Total Direct Cost (MTDC)*.
- **2 CFR 200.413** — Direct costs (identifiable with a particular project).
- **2 CFR 200.414** — Indirect (F&A) costs; **(f)** the de minimis rate (15% of MTDC).
- **2 CFR 200.405** — Allocability (cost charged in proportion to benefit received).
- **2 CFR 200.403(d), 200.412** — Consistency in treating costs as direct or indirect.
- **2 CFR 200.468** — Specialized service facilities / recharge rates (recover cost, no over-recovery, no discrimination against federal awards).
- **2 CFR 200.306** — Cost sharing or matching (valuation and the once-only rule).
- **2 CFR 200 Appendix III** — F&A rate determination for IHEs: the Facilities/Administration pools, the 26% administrative cap, cognizant-agency assignment.

**The full, statute-grounded institutional versions** (the applied methodology, the worked
rate derivations, and the plain-language overhead explainer) live in the research-data
governance corpus this planner links to. This page is the portable summary; those are the
institution's own record.
