# Monthly checks

Some of what ORDP tells people goes stale without anyone touching the code: an API price changes, an agency moves a page, a guidance document gets replaced.  Three scripts catch the mechanical part of that.  Run them on the 1st of each month.  None of them edits anything, and none is part of `npm test`, because they all depend on the network and on sites that block scripts.

## LLM API prices: `scripts/llm-price-check.mjs`

Compares the model list in `config/calculators.yaml` against BenchLM's public pricing file, and lists prices that differ, models we list that BenchLM doesn't, and new models from the providers we cover.

BenchLM is only the tripwire.  Confirm every change on the provider's own pricing page before it goes into `calculators.yaml`.  Once the whole list is confirmed, move `prices_checked` to that day.  The calculator shows that date to researchers.  A row confirmed on a different day gets its own `checked` date.  The list holds current models only, so when a provider ships a new generation, the one it replaces comes out.

```bash
node scripts/llm-price-check.mjs --prev LAST-MONTH.json --save THIS-MONTH.json
```

BenchLM is how we spot a change, not where the number comes from.  Confirm each change on the provider's own pricing page, and put the provider's figure in the config.  BenchLM's data is CC BY-NC 4.0, so keep the saved copies outside the repo.

## Cloud prices: `scripts/cloud-price-check.mjs`

Compares the AWS and Azure rows in `config/cloud-prices.yaml` with those providers' own public price feeds and lists each figure that moved.  These feeds are the source, so its numbers can go straight into the config.  It also checks Azure's AI model prices (`buy_through` in `config/calculators.yaml`).  Google has no open feed, and Claude on Azure isn't in Microsoft's, so the script prints those rows with the page to look at.  Once every row is right, move `as_of` (and each Azure route's `checked`).

```bash
node scripts/cloud-price-check.mjs
```

It exits with an error only if a feed couldn't be read, and names the rows it didn't check.  Expect the interruptible prices to move most months.

## Outside links: `scripts/link-check.mjs`

Finds every external link in `src/` and `config/`, fetches each one, and sorts the results into three groups:

- **Broken:** 404/410, no such host, or connection refused.  Fix these.
- **Moved:** the link resolves, but somewhere else.  Read the new page and ask whether it still says what we cite it for.  Redirects that only add `https`, a trailing slash or `index.html` aren't listed, and DOIs resolving to their publisher aren't either.
- **Couldn't check:** 401/403/429/5xx, a reset or a timeout.  This is usually a site that blocks scripts.  Open these in a browser before deciding anything.

```bash
npm run link-check                       # everything
npm run link-check -- --only ai          # just /ai guidance + clinical config
npm run link-check -- --save 2027-01.json
```

Placeholder links for the demo institution (anything with `northwinds` in it) are skipped.  If you've forked ORDP, change that filter to skip your own placeholders.

A link that still resolves can point at a page whose content changed.  The script can't catch that.  It only means you start each month knowing which links are definitely wrong.

## Stale AI guides: built into `npm run build:config`

Each guide in `config/ai-guidance/catalog.yaml` has `reviewed: "YYYY-MM"`, the month someone last checked it against its sources: regulations, publisher and funder policies, model names.  Every build lists any guide whose date is `review_window_months` old or more (6 by default), plus any guide with no date.  It's a warning only and never fails a build, in CI or anywhere else.  So the list shows up whenever you build, not only on the first of the month.

To clear a guide: re-read it against what it cites (`npm run link-check -- --only ai` helps), fix anything that's drifted, and then update its `reviewed` date.  If you run a layer, set the date in your layer's `ai-guidance/catalog.yaml`.  Your date then records when *your school* checked the guide against *your* policy, and the base's date stops applying to you.  `review_window_months: 0` turns the check off.

This is a different check from the layer review queue ([LAYERS.md](./LAYERS.md)).  The queue catches changes upstream made.  This catches the world changing when nobody has made a commit.
