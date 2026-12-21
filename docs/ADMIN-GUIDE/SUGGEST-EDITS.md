# Suggest-edits mode

A way for anyone to propose changes to the site's wording and prices by clicking on them, without opening a YAML file.  A reviewer (legal, privacy, IRB, a colleague) turns it on, clicks the text they want changed, writes their version, and sends you one file.  Nothing they do changes the site for anyone else.

It is a debug mode: it lives under the gear, anyone can turn it on, and a yellow bar stays on screen the whole time so a screenshot can never pass for the live site.

## Running a review

While a site is out for review, turn on the draft notice in your layer's `meta.yaml`:

```yaml
draft_notice:
  enabled: true
  text: "DRAFT COPY - OPEN FOR REVIEW"
  detail: "Under review by the Privacy Office until January 15."
```

A bar with that wording sits at the top of every page, so nobody takes the site for the finished one, and it carries a **Suggest a change** button.  Reviewers don't have to find the gear: the button turns this mode on for them, and their next click picks the text.  Set `suggest_edits: false` to show the notice without the button.  Turn the notice off when the site goes live.

**Content you've switched off still shows to reviewers.**  If the AI section is off on your site (`ai_disclosure.enabled: false`) because it hasn't been approved yet, the people approving it need to see it where it will sit.  While suggest-edits mode is on, the AI menu, its door on the home page, the first-visit banner and the footer line all show as they would with the switch on, and the yellow bar says "AI section shown for review (off on the live site)".  Turning the mode off hides them again.  This isn't a way around a secret: those pages were always reachable by typing their address, and the mode only puts back the links.

## For the person reviewing

1. Open the gear (top right; on a phone, the foot of the Menu) and switch on **Suggest edits**.  On a site showing a draft notice, the **Suggest a change** button in that bar does it for you and goes straight to step 2's click.
2. In the yellow bar, choose **Suggest a change**, then click the text.  The outline shows what you are about to pick.  Esc cancels.
3. Write your version, and say why if you like.  To flag something without rewriting it, leave the text as it is and give the reason.
4. Carry on browsing.  Your wording shows in place, in your browser only.
5. Open **Suggestions** in the bar, add your name and office, and **Download the file** (it asks for your name if you skipped it).  Then email the file to the address shown; **Start the email** opens a message for you to attach it to.

Turning the mode off shows the real site again and keeps your list.  The list lives in that browser: it does not follow you to another device.

## For the person receiving the file

Open the site, turn the mode on, open **Suggestions**, and choose **Load a file someone sent you**.  The site now shows their rewrites in place, and the list says who each one came from.  Load a second office's file on top to see both.

The file is JSON, written to be read:

```json
{
  "format": "ordp-suggested-edits",
  "version": 1,
  "summary": "3 suggestions from Jane Doe (Privacy Office) on 2026-12-18: 2 rewrites, 1 flagged without a rewrite.",
  "author": { "name": "Jane Doe", "office": "Privacy Office" },
  "site": { "institution": "Example University", "version": "1.1.0", "url": "https://planner.example.edu" },
  "changes": [
    {
      "kind": "config",
      "path": "services[slug=hot-storage].description",
      "file": "services.yaml",
      "label": "Services › Hot Storage › Description",
      "page": "/services",
      "was": "Storage you read every day",
      "now": "Storage for data in daily use",
      "note": "Plainer."
    }
  ]
}
```

There are two kinds of change:

| `kind` | What it is | How it gets applied |
|--------|------------|---------------------|
| `config` | Text or a number that comes from the config.  `path` names the exact value, `file` the YAML file it lives in (in your layer, or the base) | `npm run apply-edits` sets that value in **your layer**, never in the base.  `path` uses the same identities a layer file does: `services[slug=...]`, `mappings[service@tier]`, `explainers.<id>` |
| `text` | Words written into the app itself (a heading in a component, a guide's body).  `page` and `was` say where and what | By hand, or by an agent: search the source for `was` |

`now: null` means the reviewer flagged the text and gave a reason without rewriting it.

`was` is what the reviewer was looking at.  If the site's text has changed since, the suggestion is stale: the mode leaves it off the page and says so in the list.  Check `was` against the current value before applying anything.

## Applying a file

```bash
npm run apply-edits -- suggested-edits-jane-doe-2026-12-18.json --dry-run   # say what would happen
npm run apply-edits -- suggested-edits-jane-doe-2026-12-18.json             # do it
```

The command writes into your layer (the one `ORDP_LAYER` or `.ordp-layer` names), never into the base, and then builds the config.

- **`config` rewrites are applied.**  Each one changes only the characters of its value.  Comments, spacing and quoting around it are left exactly as written: a new description in a 2,600-line `services.yaml` is a one-line diff.  If your layer doesn't override that value yet, the command adds the few lines that do: the entry's identity and the changed key, nothing more.
- **Every change is checked twice.**  First on its own: the file is parsed again and merged over the base, and unless that one value changed and nothing else did, the change is refused and listed for a person.  Then together: if the config no longer builds, every file is put back and nothing is applied.
- **Stale suggestions are skipped**, with what the reviewer saw, what the site says now, and what they wanted.  `--force` applies them anyway, once you have looked.
- **Flags and page text are listed for a person.**  For page text the command says where it found the words in `src/`.
- **It ends with a commit message** naming the reviewer and their reasons, so the record of who asked for what goes into history.

It does not commit.  Read `git diff`, then commit.

A few things it refuses rather than guesses, and lists for a person: adding a key to a map or list your layer wrote on one line (`{ ... }`, `[ ... ]`), and a change that names a whole section instead of one value.

## How a click finds its value

Nothing on the page is tagged.  The config is indexed by its own words, and the clicked text is matched against that index (ignoring spacing, and matching Markdown by what it renders to).  Two consequences worth knowing:

- **A few words can match the wrong thing.**  "What it costs" is a heading in the app and also a column title in an explainer.  For short text the match is believed only when other text from the same entry is on the page too.  When it isn't, the suggestion is recorded as page text, and the edit window offers the setting as a second choice.
- **Values that never appear as themselves need a tag.**  A price renders as "$23 per terabyte", so the Details window's price carries `data-edit-path="services[slug=...].cost_model.price"`.  Add the attribute to any element whose text is computed from a single config value.

Text built from a template with placeholders (`{assistant}`), and computed text ("about $58/mo always on"), is recorded as page text.

## Limits

- The picker needs a pointer or a tap.  It can't be driven from the keyboard alone.
- The site reads the config as built, so it can't tell which values come from your layer and which from the base.  `apply-edits` settles it: everything goes into your layer.
- It doesn't know who anyone is.  Any visitor can turn it on; all they can do is make a file.

Code: `src/lib/configEdits.js` (the logic, tested in `tests/configEdits.test.js`), `src/stores/editsStore.js`, `src/components/edits/`; `scripts/apply-edits.js` and `scripts/lib/applyEdits.js` (tested in `tests/applyEdits.test.js`).
