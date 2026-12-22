# OpenResearchDataPlanner User Guide

Plan your research data infrastructure and generate content for your grant proposal.

**Time to complete:** 5-15 minutes

---

## Who Is This Tool For?

**All Northwinds researchers** who need data infrastructure for their research — whether you're storing microscopy images, running genomics pipelines, or planning compute for simulations.

### Do I Need to Use This?

**Not mandatory, but recommended.** This is a self-service planning tool that helps you:

- Figure out what you need before contacting IT
- Get budget numbers for your grant proposal
- Generate draft DMP (Data Management Plan) text
- Submit infrastructure requests

Our Research IT team handles many requests, and this tool helps you get answers quickly without waiting for a consultation. You can always contact us directly if you prefer — but most researchers find the tool faster.

### What if I Don't Know What I Need?

That's exactly what the calculators and wizard are for. You describe your research ("I have 50,000 survey responses" or "I'm doing RNA-seq on 200 samples") and the tool translates that into storage and compute requirements.

---

## Key Terms

| Term | What It Means |
|------|---------------|
| **TB** | Terabyte — 1,000 GB. About 200,000 high-resolution photos. |
| **Service Units (SU)** | A billing unit for compute time. 1 SU = 1 CPU-core for 1 hour. A 16-core job running 2 hours = 32 SU. |
| **GPU-hours** | Graphics processor time for machine learning and simulations. |
| **F&A** | Facilities & Administrative costs (also called "indirect costs"). The university's overhead rate applied to your direct costs. Typically 50-60% depending on your grant type. |
| **DMP** | Data Management Plan — required by most funders. Describes how you'll store, protect, and share your data. |
| **Tier** | Data security level (L1-L4) based on sensitivity. Determines which services you can use. |
| **PHI** | Protected Health Information — patient data covered by HIPAA. |
| **FERPA** | Family Educational Rights and Privacy Act — protects student educational records. |

---

## What OpenResearchDataPlanner Does

OpenResearchDataPlanner helps you:

1. **Estimate your needs** — Use calculators to translate your research into storage and compute requirements
2. **Browse services** — See what's available and how it maps to data security tiers
3. **Build your slate** — Collect the services you need in one place
4. **Get cost estimates** — Calculate budget figures for your grant proposal
5. **Generate draft DMP text** — Create Data Management Plan language as a starting point
6. **Send your plan to Research Computing** — Export the JSON when you're ready to request services

Your progress is saved automatically in your browser, and you can keep several plans at once.

---

## Two Ways to Use This Tool

### The Guided Path (Wizard)

**Best for:** First-time users, anyone unsure where to start

On the welcome page, click **"Get started"** under **Plan**. The wizard walks you through:

1. **Data Classification** — What security tier fits your research?
2. **Grant Period** — How long is your project?
3. **Data Retention** — How long must you keep data? (High-risk L3 projects only)
4. **Service Selection** — What do you need?
5. **Software** — Licensed or campus software your project needs
6. **Usage Estimates** — How much of each service?
7. **Results** — Your budget and DMP text

At the end, your selections are added to your **Service Slate**.

### The Explore Path

**Best for:** Experienced users, those who know what they need

The welcome page has the same three doors as the menus across the top of every page: **Plan**, **AI in Research**, and **Browse**.  Skip the wizard and go straight to what you need:

- **Estimate** (under Plan) — Use calculators to figure out storage, compute, and GPU requirements
- **Tier Check** (under Plan) — A few questions about your data tell you its security tier
- **Services** (under Browse) — See all available services in a matrix by security tier
- **AI in Research** — Short guides for using AI in your research or teaching; start with the core six

Add items directly to your slate, then review and submit when ready.

---

## Your Service Slate

The **Service Slate** is your collection of proposed services. Think of it as a shopping list for research infrastructure.

### The Slate Footer

A blue footer bar appears at the bottom of the screen:

- **Empty:** "Start building your slate by exploring services or calculators"
- **Has items:** Shows count, total cost, and buttons to expand or review
- **Submitted:** Shows your request ID and status

### Adding to Your Slate

You can add items to your slate from:

- **Calculators** — Click "Add to Slate" after calculating your needs
- **Service Matrix** — Click "Add" next to any service
- **Wizard** — Complete the estimate step to sync your selections

### Managing Your Slate

Click the slate footer to expand and see all items. You can:

- **Remove items** — Click the trash icon next to any item
- **Clear everything** — Click "Clear slate" to start over
- **Export for Grant** — Download your estimates for your proposal
- **Send your plan** — the JSON export is how a plan reaches Research Computing

---

## Calculators

Calculators translate your research into infrastructure requirements.

### Storage Calculators

| Calculator | You describe... | We calculate... |
|------------|-----------------|-----------------|
| **Microscopy** | Resolution, bit depth, channels, Z-stacks | TB of storage |
| **Photography** | Image type, file count | TB of storage |
| **Genomics** | Sequencing type, sample count | TB of storage |
| **Video** | Resolution, hours of footage | TB of storage |
| **Medical Imaging** | Scan type, study count | TB of storage |
| **Documents** | Document type, file count | TB of storage |

### Compute Calculators

| Calculator | You describe... | We calculate... |
|------------|-----------------|-----------------|
| **Genomics Pipelines** | Pipeline type, sample count | Service Units (SU) |
| **Simulations** | Software, system size, time | Service Units (SU) |
| **Batch Processing** | Processing intensity, file count | Service Units (SU) |
| **Statistics** | Analysis type, run count | Service Units (SU) |

### GPU Calculators

| Calculator | You describe... | We calculate... |
|------------|-----------------|-----------------|
| **ML Training** | Model size, training runs | GPU-hours |
| **ML Inference** | Workload type, item count | GPU-hours |
| **GPU Simulation** | Package, simulation time | GPU-hours |

### API Costs Calculators

| Calculator | You describe... | We calculate... |
|------------|-----------------|-----------------|
| **LLM API Costs** | Provider/model, token volume (input + output), requests per day, time period | Estimated $ cost |

### How Calculators Work

1. **Select a calculator** from the category grid
2. **Use presets** for quick estimates (e.g., "Confocal Core" for microscopy)
3. **Adjust inputs** for your specific situation
4. **View the calculation** breakdown (click "Show calculation")
5. **See relatable comparison** (e.g., "About 200,000 photos")
6. **Say how often** (compute and GPU only). The result is the total for the work you described, but budgets run by the month. Pick once during the grant, every year, or every month, and the calculator shows the monthly figure it will budget
7. **Add to your slate** when satisfied

### Safety Buffer

All estimates include a 1.5× safety buffer for processing intermediates and unexpected needs. This is the industry standard for grant budgeting.

---

## Service Matrix

The Service Matrix shows all available services organized by security tier.

### Understanding the Matrix

- **Rows:** Services grouped by category (Compute, Storage, etc.)
- **Columns:** Security tiers (L1, L2, L3, L4)
- **Cells:** Availability status for each combination

### Availability Icons

| Icon | Meaning |
|------|---------|
| ✓ (green) | Available — automatic provisioning |
| ⚠ (yellow) | Requires review — needs approval before use |
| ℹ (orange) | Consultation required — talk to Research IT first |
| ✗ (gray) | Not available for this tier |

### Service Details

Click a service's name, or its **Details** button, to see everything about it in one place: a full description, what it costs, the terms at each security tier, compliance notes for sensitive data, and services that pair well with it.  **Full service page** opens your institution's own page for that service.  **Copy link** gives you a link that opens straight to those details, handy for sending to a colleague.

### Quick Add

Click **"Add"** on any service to add it to your slate:

1. Enter the quantity you need
2. Or use a calculator to estimate ("Not sure? Use a calculator")
3. Click "Add to Slate"

---

## Data Classification (Tiers)

Your data security tier determines which services you can use.

### Tier Overview

| Tier | Name | Examples |
|------|------|----------|
| L1 | Low Risk | Public datasets, published results, open-source code, model organism data |
| L2 | Medium Risk | Pre-publication data, proprietary methods, NDA-protected work, coded biobank samples |
| L3 | High Risk | Patient data (PHI), student records (FERPA), human genomic data, identifiable research participants, export-controlled *topics* that qualify as publishable fundamental research (FRE, ECO-confirmed) |
| L4 | Restricted | Genuinely restricted export-controlled work (controlled inputs, physical exports, or a publication/personnel restriction), CUI, defense research, USDA Select Agents |

### Choosing Your Tier

**If you're unsure:** Click **"Check Your Tier"** on the welcome page. The questionnaire walks you through specific questions about:
- Human subjects research
- Biological samples and organism source (human, mouse, wildlife, etc.)
- Government contracts and export control
- Confidentiality agreements

**For genomics researchers:** The questionnaire distinguishes between human genomic data (typically L3), model organism data (typically L1), and wildlife/endangered species data (case-by-case).

**If you know your tier:** You can browse services and add to your slate directly. Your tier will be confirmed when you submit.

### Tier Required for DMP

To generate Data Management Plan text, you need to specify your tier. Cost estimates work without it.

---

## Exporting and Submitting

### Export for Grant

Generate budget content for your proposal:

- **Cost breakdown** — Monthly and annual costs for each service
- **F&A calculation** — Indirect costs at your institution's rate
- **DMP text** — Draft language for your Data Management Plan (requires tier)

### Send your plan to Research Computing

There's no submit button in the planner.  When you're ready to provision services, export your plan and send it to Research Computing:

1. Click **"Export for Grant"** in your slate
2. In the export dialog, optionally add your contact info and any notes for IT
3. Download the **JSON** option (labeled "JSON (for Research Computing)")
4. Send that file to Research Computing via email or a help ticket

The JSON file contains your full request for their review and approval.

**Note:** You don't need to complete the tier classification to submit. Research Computing can help determine the right tier during consultation.

---

## Wizard Walkthrough

If you're using the guided wizard path, here's what to expect. The exact steps adapt to your data tier — most projects see seven steps; High-risk (L3) projects add a Data Retention step, and Restricted (L4) projects go straight to a consultation (see below).

### Step 1: Welcome

Click **Get started** under **Plan** to begin.  The page also has doors to the AI guidance and to the service, software, and glossary catalogs.  Once a plan is under way, the Plan door shows which step you're on and offers **Continue your plan**.

### Step 2: Data Classification

Select your security tier or take the questionnaire. See [Data Classification](#data-classification-tiers) above.

### Step 3: Grant Period

Set your grant duration:
- Presets: 1, 2, 3, or 5 years
- Custom: Enter a specific number of months. (Optionally add a start date for your DMP — only the duration affects cost estimates.)

### Step 4: Data Retention (High-risk L3 only)

Specify how long you must keep data after the grant ends. This helps calculate archive storage needs. This step appears only for High-risk (L3) projects.

### Step 5: Select Services

Choose services from:
- **Bundles** — Pre-configured combinations for common use cases
- **Individual services** — Pick exactly what you need

### Step 6: Software

Select any licensed or campus software your project needs. This step is optional — skip it if it doesn't apply.

### Step 7: Usage Estimates

Enter how much of each service you need:
- Use presets for quick estimates
- Click **Not sure? Use a calculator** under a storage, compute or GPU estimate to work it out from your samples, files or runs. The result fills in that service's estimate
- Apply available subsidies

### Step 8: Results

View your draft:
- Budget estimate with costs
- Draft DMP text (copy or download)
- Next steps for your tier

**This is where the conversation starts, not where it ends.**  The estimate and the DMP text are a first draft to take to your research IT support.  They will check that it fits your project and work out the details with you before anything goes into a proposal or gets set up.  The results page, the slate, and every file you export say so at the top.

Your selections are automatically added to your slate.

### Restricted (L4) Projects

If you select the Restricted (L4) tier, the wizard skips the planning steps and takes you straight to a **Consultation** step — Restricted data requires Research IT involvement before anything is provisioned.

---

## Tips & FAQ

### Can I mix wizard and explore modes?

Absolutely. Items added from calculators or the service matrix appear in your slate alongside wizard selections.

### Is my data saved?

Yes. Every plan saves automatically in the browser you're using, slate items included, and stays there after you close the tab. **Your plans** on the home page lists them. From there you can open, rename, copy, download or delete a plan. **Start a new plan** puts the current one away; it doesn't erase it.

Plans stay in that one browser. Clearing its site data removes them, so download any plan you'd hate to lose.

### Can I continue on another computer?

Yes. Download the plan file (from **Your plans**, the Results step, or **Get Help → Save & Continue Later**), then choose **Open a plan file** on the home page of the other computer. The two copies are separate from then on: changes to one don't reach the other.

### What if I pick the wrong tier?

You can change it. If you've already sent your plan, contact Research IT to adjust it.

### The costs are estimates, right?

Yes. Actual costs may vary based on:
- Actual usage vs. estimates
- Pricing changes during your grant
- Subsidy approval status

Always confirm with your research computing team before finalizing your budget.

### Why does this tool exist?

Research IT gets many similar questions: "How much storage do I need?" "What will this cost?" "What should I put in my DMP?" This tool provides immediate answers to those questions so you don't have to wait for a consultation.

It's particularly helpful when:
- Writing a grant proposal with a tight deadline
- Comparing different infrastructure options
- Getting a ballpark budget before talking to IT

### I'm not sure if my data is "sensitive" — should I be worried?

Take the **Tier Check** questionnaire on the welcome page. It asks specific questions about your data (human subjects, government contracts, etc.) and recommends the appropriate security level.

When in doubt, err on the side of caution. It's easier to relax restrictions than to contain a problem.

### Can I share my plan?

Yes. Send a colleague the plan file, or the JSON you export for Research Computing. They choose **Open a plan file** on the home page and get their own copy to look at or change. If their planner doesn't list something you picked, it tells them what was left out.

### I need help

Look for the floating **"Get Help"** button (bottom-right) or contact information in the footer. Real humans are available — this tool is here to help, not replace, our team.

---

## Understanding Compliance

### High-tier (L3) Timeline

Most HIPAA/FERPA projects:

1. **Complete planner** (~10 min)
2. **Consultation** (1-3 days)
3. **BAA verification** (same day to 1 week)
4. **Environment setup** (1-3 days)
5. **Training** (~30 min)

**Total: 3-7 business days**

Export-controlled projects that qualify as fundamental research (FRE) follow the same path, but swap BAA verification and HIPAA training for an **Export Control Officer review** (3-5 days) that confirms the exclusion applies.

### Restricted (L4) Timeline

This timeline applies to *genuinely* restricted work — controlled inputs, physical
exports, or projects under a publication or personnel restriction. If the export-control
review confirms your work is publishable fundamental research (the Fundamental Research
Exclusion), your project is handled at **High (L3)**, not Restricted, and the enclave
steps below don't apply.

1. **Complete planner** (~10 min)
2. **Consultation** (1-3 days)
3. **Export control review** (3-5 days)
4. **Security assessment** (1-2 weeks)
5. **Enclave provisioning** (1-2 weeks)
6. **Certification** (3-5 days)
7. **Training** (~2 hours)

**Total: 3-6 weeks**

### Deadline Pressure?

Contact Research IT immediately with your deadline. We can often:
- Prioritize your consultation
- Work steps in parallel
- Pre-stage infrastructure while approvals complete

---

## Keyboard Navigation

| Key | Action |
|-----|--------|
| Tab | Move between controls |
| Enter/Space | Activate buttons |
| Escape | Close modals |
| Arrow keys | Navigate within lists |

---

## Getting More Help

### In-App

- **Calculators** — Guided estimation for storage and compute
- **Service Matrix** — Browse all services by tier
- **AI Guide** — Decision applets for using AI tools with research data (header tab, or `/ai`). Its Data Check asks export-controlled projects about the Fundamental Research Exclusion: publishable fundamental research with only your own results going into the AI tool rates High (L3), pending Export Control Officer confirmation, rather than Restricted
- **Slate footer** — Quick access to your selections

### Documentation

- [Customization Guide](ADMIN-GUIDE/CUSTOMIZE.md) — For administrators
- [Architecture](ARCHITECTURE.md) — Technical overview

### Contact

Contact information appears in the footer. For issues with the tool itself, contact your system administrator.
