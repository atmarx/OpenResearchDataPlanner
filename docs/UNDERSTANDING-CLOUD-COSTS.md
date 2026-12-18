# Understanding Cloud Costs

*The cloud is a meter, not a machine — and everything expensive follows from that one difference. Written for the researcher, not the finance office.*

---

> **For the build owner / a forking institution.** This is the cohesive cloud-costs module,
> consolidated from the `CLOUD-CONCEPTS-PRIMER.md` lesson draft. It teaches the *concepts*;
> the per-platform **optimization levers (AWS/Azure/GCP)** live in the companion sub-page
> [Optimizing Cloud Costs](./CLOUD-COST-OPTIMIZATION.md). The on-prem *cost* side — why the
> institution's own iron is cheaper, and the rules behind its rates — lives in the
> governance corpus this planner links to (see [Cost Recovery Basics](./COST-RECOVERY-BASICS.md)).
> All text; adapt the strings for your institution. Destined for the guidance hub, with the
> just-in-time links noted per section.

---

## 1. The one idea: the cloud is a meter, not a machine

You already know how research computing money works on campus, even if nobody said it out
loud: an HPC allocation is a **prepaid card with a hard stop.** You get 500,000 service
units, you burn them, and when they're gone the scheduler tells you no. Annoying, maybe — but
nobody ever got a surprise bill from the cluster.

Cloud, by default, is the opposite: a **credit card with no limit and a statement that
arrives five weeks late.** Every hour, every gigabyte, every API call runs a meter, and the
meter does not care whether the usage was science, an accident, or a bot. The bill arrives
after the month closes, long after anything could have been done about it.

One more difference, and it's the important one. When you blow through an estimate **on
campus**, the institution can usually forgive it — the machines were already bought, so mercy
costs queue time, not money. When you blow through an estimate **in the cloud**, there is a
real invoice, and someone has to pay it: your grant, your department, or central IT. **The
bill always finds a fund.** Forgiveness on-prem is cheap; in the cloud it can only be
re-homed, never erased.

Everything in this lesson is just managing that difference.

## 2. Sixty seconds of cautionary tale

The Friday before spring break, a grad student in Dr. Yev Transom's lab launched a
hyperparameter sweep on a four-GPU cloud node — roughly $25 an hour — and went home. Nobody
looked at it for ten days. The sweep burned about **$6,100**. The award had **$1,800** left.

Notice what *didn't* go wrong: nobody was careless by cluster standards. On the HPC system
that same habit — submit and walk away — is fine, because the allocation is the ceiling and
the queue is the brake. In the cloud there was no ceiling, so the meter *was* the brake, and
meters don't brake.

The fix wasn't "be more careful." The fix was a $200 quota on the sandbox and an
auto-shutdown rule — which is this whole lesson in one sentence: **the cloud will rent you
exactly as much rope as you ask for, so decide the length before you start climbing.**

## 3. The four ways to buy the same computer

Cloud providers sell identical hardware under four different deals. Picking the right deal per
workload routinely changes a budget by 30–60% — it's the highest-leverage decision after "how
much do I actually need." *(For the exact product names and discounts per cloud, see the
[optimization sub-page](./CLOUD-COST-OPTIMIZATION.md); the concepts are here.)*

**On-demand** — the default. Metered by the second, most expensive per hour, zero commitment.
*A taxi with the meter running.* Right for: short, bursty, unpredictable work. Wrong for:
anything that runs all semester (you're taking a taxi to work every day for a year).

**Spot / preemptible** — the same machine at 60–90% off, because the provider can take it back
on short notice: two minutes' warning on some clouds, thirty seconds on others. *Flying
standby.* The eligibility test is concrete: **can your job save its state in under a minute?**
If yes — and if you've used the cluster's scavenger queue, it already can; this is the same
skill wearing a different name — then spot stops being a discount and becomes the **single
biggest cost-control lever in the cloud**: making a workload checkpointable is worth more to
your budget than any reservation, any negotiation, any ceiling. It's the one place where a
software engineering practice converts directly into money. (Checkpoint on a timer, too, not
just on the warning — the warning is a courtesy, not a promise. And GPU spot runs shallower
and scarcer than CPU spot — check availability before you plan a thesis around it.) Right for:
batch work that can die and resume. Wrong for: databases, live services, anything that can't
save its state fast.

**Reserved / committed use** (names vary: reserved instances, savings plans, committed-use
discounts) — a **financial** promise: commit to one or three years of a baseline, get 30–60%
off that baseline. *A gym membership instead of day passes: cheaper per visit, if you actually
go.* Two things researchers consistently get wrong about it, one in each direction:

- It is **a discount, not a guarantee.** A membership doesn't promise a free treadmill at
  6pm; a reservation (in the usual, "regional" sense) doesn't promise the hardware exists when
  you ask. It's a billing arrangement.
- It's also a **purchasing tactic**: if grant money must be spent by September, a prepaid
  reservation can convert use-it-or-lose-it dollars into next year's compute at a discount.

> **Before you try the spend-down move, one hard rule.** Prepaying next year's compute with
> *this* year's expiring federal dollars runs straight into the **period-of-performance and
> allocability** rules (2 CFR 200.309; 200.403–405): a cost generally has to benefit the award
> during its period, and buying capacity you'll consume after the award ends — or on a
> different project — is the kind of thing that turns up as an audit finding. It can be
> legitimate, but it is **not** a DIY move. Talk to research computing and sponsored programs
> *first*; there are real rules, and they are specific.

Right for: the steady base — the always-on lab server, the JupyterHub, the database. Buy the
floor reserved, burst the rest on-demand or spot.

**Capacity reservation** — the **physical** promise: you pay for hardware whether it's running
or not, and in exchange it is guaranteed to be there when you need it. *A reserved parking
spot: you pay for the month even on the days you bike.* This is expensive insurance, and most
researchers asking for "reserved" actually want the gym membership, not the parking spot. The
research-shaped exception: **short-term GPU capacity blocks** — booking a specific window of
GPU capacity for a training run, the way you book beam time or a confocal slot. You pay for
your slot whether your model converges or not, and that's the deal you wanted.

*(Vendors blur these — some products bundle the discount and the guarantee together, and every
cloud names them differently. The two underlying promises — cheaper-if-committed vs.
there-when-needed — are the concepts that don't move.)*

**The same $4,000, four ways:** roughly 1,100 A100 GPU-hours on-demand — or about 1,600
reserved — or 4,000+ on spot, if your jobs checkpoint in under a minute. Same money, same
silicon, up to 4× the science. That's why this section exists.

## 4. The two knobs that quietly decide your bill

### Idle — the meter runs while you sleep

The most common budget-killer in research cloud isn't a big experiment. It's **Friday**: the
notebook VM left running over break, the forgotten endpoint, the dev box nobody owns anymore.
On campus, an idle node is the center's problem. In the cloud, idle is *your line item*,
billed at the same rate as science.

The controls are boring and they work: auto-shutdown schedules (nights, weekends), idle
timeouts on VDI sessions, scale-to-zero on services that can sleep. Ask for them by name when
you request the resource.

One gotcha worth a sticky note: **"off" is not $0.** A stopped VM keeps paying for its disks,
its static IP, its load balancer. Stopping the machine stops the big number, not the whole
number. (Deleting is $0. Stopping is a diet.)

### Ceilings — "open-ended" is a choice, not a fact

Some workloads scale with load: VDI pools that grow with logins, LLM APIs billed per token,
autoscaling services that add machines when traffic arrives. These feel unbudgetable — the
cost depends on demand, and you don't control demand.

Here's the reframe: **nothing in the cloud is open-ended unless you leave the ceiling unset.**
Every autoscaler has a max instance count. Every VDI pool has a max session count. Every sane
LLM setup has a per-key spending cap. Set the max, and your worst-case month becomes arithmetic
instead of anxiety: `max × rate × hours`. If the arithmetic scares you, lower the max — *that's
the knob doing its job.*

Two bonuses come free with a ceiling:

- **Elastic services fail gently at their cap.** A capped VDI pool doesn't crash — it stops
  adding seats. A capped API queues or sheds requests. Running work keeps running; the service
  just stops growing. Compare that to what a cap does to a batch job, and elastic workloads
  turn out to have the *kindest* brakes in the fleet.
- **Hostile load stops being an unbounded risk.** A public endpoint can be hammered by bots
  that give you zero science and a real bill. With a ceiling, an attack is a capped cost and an
  alert instead of a disaster. (Rule of thumb: nothing public-facing without talking to
  research computing first — they'll put a shield in front of it and a ceiling behind it.)

### Data pays a toll on the way out

Getting data **into** the cloud is free. Getting it **out** costs real money — on the order of
**$90 per terabyte**. And the archive tier — the attic — charges you to bring boxes back down,
sometimes with hours of notice.

For a data management plan this matters at one specific moment: **the end of the grant**, when
the data comes home or moves to the repository. Fifty terabytes coming out is a ~$4,500 line
item that belongs *in the proposal*, not in a panicked email to your program officer in year
five. Budget the exit when you budget the entrance. *(Many clouds waive egress when you're
leaving for good, and some offer a research-network discount — see the
[optimization sub-page](./CLOUD-COST-OPTIMIZATION.md).)*

## 5. How to budget a cost that depends on load

The honest answer to "how do I budget VDI / LLM usage / anything elastic" is a method, not a
number. Five steps, in order:

**Think in units, not dollars.** "$4,000 of cloud" is a number you can't feel. "~2,600 VDI
seat-hours" or "~130,000 GPT-4-class queries" or "~1,100 A100-hours" is a quantity you can
sanity-check against your actual plans — *that's a full semester of a 25-student course meeting
twice a week* is a sentence a reviewer can believe. Convert money into units of work first; the
planner's calculators exist to do exactly this translation. (Rates drift; re-check them at
proposal time. The method doesn't drift.)

**Pilot first — spend $200 to learn your burn rate.** Nobody can forecast load from a blank
page, and you don't have to: a two-week sandbox *measures* it. Your pilot burned $180 in
tokens? Your class deployment is roughly 40× that load; budget ~$7,200 and cite the pilot. This
is just empirical method applied to money — you'd never estimate a reaction yield without a test
run; don't estimate a cloud budget without one. Small spend generates the data that justifies
big spend.

**Write down two numbers, not one.** The **forecast** — what you expect a normal month to cost
— goes in the budget justification. The **ceiling** — the most it can possibly cost, set as an
actual quota/cap/max in the console — goes in your risk paragraph. The forecast is a hope; the
ceiling is a contract with yourself. Reviewers (and your department's finance folks) relax
visibly when a plan shows both.

**Watch a date, not a percentage.** "82% consumed" is trivia. "**At your current rate this
exhausts May 3rd, and your award ends June 15th**" is a decision you can act on. Cars stopped
showing gallons and started showing range for exactly this reason. Ask for alerts at 50/75/90%
— but ask hardest for the projection.

**Decide what happens at zero — while you're calm.** Three respectable options: **hard stop**
(fine for sandboxes and coursework — data persists, compute pauses), **degrade** (the VDI pool
shrinks, the API drops to a cheaper model), or **pre-authorized overdraft** (the chair agrees
*in advance* to backstop up to $X). Any of the three is fine. Choosing at 2 a.m. mid-incident is
not. It's a form field at request time, not an emergency.

## 6. The same math on campus — and the different mercy

Everything above makes you better at estimating **on-prem** asks too — units instead of vibes,
pilots before scale, knowing your idle profile. An allocation request built that way gets
approved faster because it's checkable.

But keep the asymmetry straight, because it changes how much safety margin you owe each
environment:

| | On campus (HPC, campus storage) | Cloud |
|---|---|---|
| The money model | Prepaid allocation, hard stop built in | Postpaid meter, no stop unless you set one |
| A blown estimate costs | Queue time, a sheepish email | Real dollars from a real fund |
| A usage spike is | Forgivable — the iron was already bought | An invoice — forgivable by *nobody*, only re-homeable |
| Idle is | The center's problem | Your line item |
| The brake is | The scheduler | Whatever ceiling you remembered to set |

On campus, the institution can afford to be generous with overages because the marginal cost of
a spike is nearly zero — mercy is cheap when the capacity is sunk. In the cloud, mercy has an
invoice number. So: cloud plans carry ceilings and zero-behaviors that campus plans never
needed. That's not cloud being hostile — it's cloud being *metered*, and meters are honest.

## 7. Why the institution runs its own iron

There's a fair question hiding under all of this: if the cloud is so fiddly, why does the
institution bother running its own hardware at all? The honest answer is a number — and it's
worth showing you the *whole* number, including the part that doesn't flatter us.

Here's the gap between the institution's own rates and the **compliant** cloud equivalent (the
apples-to-apples comparison — same isolation, same agreements, same encryption; see §8 for what
"compliant" actually costs). Illustrative figures, but honest in shape:

| Resource | On-prem rate | Compliant cloud equivalent | The gap |
|---|---|---|---|
| Warm storage (per TB-month) | ~$3–4 | ~$12.50–13 | **~3–4×** |
| CPU (per core-hour) | ~$0.04–0.08 | ~$0.04–0.05 | **~parity** |
| A100 GPU (per GPU-hour) | ~$0.20–0.35 | ~$3.67–4.10 | **~10–20×** |

Read that CPU-parity row as a *feature*, not an embarrassment. We are **not** cheaper on
everything, and saying so out loud is exactly what makes the 10–20× GPU number believable. A
comparison that claimed the institution wins on every line would read like a sales brochure; one
that admits "cloud CPU is about a wash, so use whichever is convenient" earns the right to be
trusted on storage and GPUs, where the gap is enormous.

Why is on-prem so much cheaper where it's cheaper? Because the institution charges you its
**cost**, not the market's price — depreciation on hardware, power, and the staff to keep it
alive, and nothing more. It is federally forbidden from charging you the market value, which is
the whole reason the gap exists and the whole reason it's yours to keep. (That's a rule with real
teeth behind it; the [Cost Recovery Basics](./COST-RECOVERY-BASICS.md) page is the short version,
and the governance corpus is the long one.) The planner shows both numbers side by side precisely
so you can see what the institution is absorbing on your behalf — the value is real, and it's
largest exactly where research needs it most: storage and GPUs.

## 8. What "compliant cloud" actually means

Everything so far has been about *cost*. This section is about the other thing that decides
whether research data can go to the cloud at all — *compliance* — and it works nothing like
people expect.

**Same model, different paperwork.** Two labs run the *identical* model — same weights, same
outputs. One pipes patient notes through a consumer chat API; the other runs it in an enterprise
cloud tenant under a signed Business Associate Agreement. One is a HIPAA violation, the other is
defensible research — and *the model never changed.* What changed is **who is contractually on
the hook for the data, and where the data lives.** Compliance was never a property of the
algorithm. It's a property of the paperwork and the plumbing around it.

**That contract has three front doors**, and they're not even the same shape:

- **Microsoft** doesn't hand you a "BAA" to sign — the business-associate terms are baked into
  the **Data Protection Addendum + Product Terms**, and they attach automatically once a
  HIPAA-covered customer accepts the DPA for a HIPAA-eligible service.
- **AWS** makes you **actively accept** its Business Associate Addendum, self-service, in **AWS
  Artifact** — one click designates the account (or the whole org) as PHI-capable, restricted to
  its HIPAA-eligible services.
- **Google Cloud** has you **accept the BAA in the Cloud Console**, covering its in-scope
  products.

Behind every door is the same thing: a **standard-form, take-it-or-leave-it** agreement. You can
always *ask* to negotiate; the answer is no — because the terms mostly aren't the vendor's to
change. The required contents of a BAA are dictated by the regulation itself (45 CFR 164.504(e));
what you're accepting is largely the statute's floor wearing the vendor's letterhead. (Eight
figures of committed spend might move the *commercial* terms — price, SLAs, liability caps — but
not the HIPAA obligations, which are pinned for everyone.)

**And here's the part people most need to hear: a signed BAA is not a protect-all umbrella. It is
the agreement that lets you *try.*** It covers the *contract*; you still owe the *build.* Signing
it opens the door — walking through it compliantly still takes a defensible architecture,
documented hardening, and controls you actually operate.

**Which is why we ask for a security writeup up front.** A System Security Plan–style writeup —
what data, what tier, where it lives, who can touch it, how it's encrypted and backed up, and what
happens at the end — filed *before* the project starts does two jobs at once:

- it gives **IT a chance to weigh in** while the architecture is still cheap to change (far better
  than discovering the problem after the data's already flowing), and
- it gives the institution **something concrete to point to** if an auditor ever asks.

The BAA says the vendor is on the hook for their part; the security plan is how you show you're
holding up yours. The two together — instrument plus documented build — are what "compliant"
actually means. Neither is sufficient alone.

**The same logic runs through DUAs** (Data Use Agreements — for limited data sets, or terms a data
provider imposes): different instrument, identical principle. The contract and the data's location
decide what you may do, not the software you run. It generalizes to the whole tier system: the
question is never "what tool is this," it's "who's on the hook, where does the data live, and can I
show my work."

## 9. Who's watching with you

You are not doing this alone, and the system is built so that the scary version — a surprise
five-figure bill — is the thing that *can't* happen when the pieces are in place:

- **Education** (this lesson, the planner's calculators) is where budgets get realistic — before
  the grant is even submitted.
- **Reminders** (burn-down notes and projected-empty dates, in the tools you already use) are how
  drift gets caught — neutral nudges, not nastygrams.
- **Guardrails** (ceilings, caps, and shields, set with research computing) are for the rare bad
  day — they exist so the worst case is survivable, and if one ever fires, the response is a
  conversation, not a bill.

And the promise that comes with the guardrails, worth stating out loud: **you'll know your limit
before you start, you'll be warned before anything declines, a decline blocks *new* usage rather
than killing running work, and you will never get a surprise bill.** Plans made here flow into the
institution's chargeback system during the grant, so the statement you get each month reconciles
against the estimate you built today.

The cluster taught you to respect the queue. The cloud asks you to respect the meter. Both are
learnable — and the meter, unlike the queue, will tell you exactly what it's going to do before it
does it. You just have to ask in advance.

---

## Before you put cloud in a budget — the checklist

- [ ] **Piloted** for two weeks and measured the actual burn rate
- [ ] **Converted** grant dollars into units of work (seat-hours, GPU-hours, queries, TB) and
      sanity-checked them against the science
- [ ] **Two numbers written down**: expected monthly spend *and* the ceiling (and the ceiling is
      set in the console, not just in the plan)
- [ ] **Purchase model matched to workload**: steady base reserved, bursts on-demand — and batch
      that can checkpoint in under a minute goes on spot, the biggest single saver
- [ ] **Idle policy chosen**: auto-shutdown schedule / idle timeout / scale-to-zero — and you know
      what still bills when "off"
- [ ] **Alerts requested**: 50/75/90% plus a projected-exhaustion date
- [ ] **Zero-behavior decided**: hard stop, degrade, or named backstop
- [ ] **The exit bill budgeted**: egress + retrieval for the data coming home at end of grant
- [ ] **Security writeup on file** (if the data is sensitive): the BAA/DUA is in place *and* the
      SSP-style plan is written, so IT has weighed in and there's something to show an auditor
- [ ] **Spend-down move cleared with sponsored programs** (if prepaying to use expiring funds) —
      never a DIY call

---

*This module consolidates the cloud-costs lesson drafted in the OpenChargeback working session
(2026); the per-platform optimization levers live in [Optimizing Cloud Costs](./CLOUD-COST-OPTIMIZATION.md),
and the on-prem cost methodology it references lives in the research-data-governance corpus. Written
to the researcher, one concept at a time; adapt the strings for your institution.*
