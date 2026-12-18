# Suggest-edits mode

A way for anyone to propose changes to the site's wording and prices by clicking on them, without opening a YAML file.  A reviewer (legal, privacy, IRB, a colleague) turns it on, clicks the text they want changed, writes their version, and sends you one file.  Nothing they do changes the site for anyone else.

It is a debug mode: it lives under the gear, anyone can turn it on, and a yellow bar stays on screen the whole time so a screenshot can never pass for the live site.

## For the person reviewing

1. Open the gear (top right; on a phone, the foot of the Menu) and switch on **Suggest edits**.
2. In the yellow bar, choose **Suggest a change**, then click the text.  The outline shows what you are about to pick.  Esc cancels.
3. Write your version, and say why if you like.  To flag something without rewriting it, leave the text as it is and give the reason.
4. Carry on browsing.  Your wording shows in place, in your browser only.
5. Open **Suggestions** in the bar, add your name and office, and **Download the file**.  Send it to whoever runs the site.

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
| `config` | Text or a number that comes from the config.  `path` names the exact value, `file` the YAML file it lives in (in your layer, or the base) | Set that value in **your layer**, never in the base.  `path` uses the same identities a layer file does: `services[slug=...]`, `mappings[service@tier]`, `explainers.<id>` |
| `text` | Words written into the app itself (a heading in a component, a guide's body).  `page` and `was` say where and what | By hand, or by an agent: search the source for `was` |

`now: null` means the reviewer flagged the text and gave a reason without rewriting it.

`was` is what the reviewer was looking at.  If the site's text has changed since, the suggestion is stale: the mode leaves it off the page and says so in the list.  Check `was` against the current value before applying anything.

**There is no apply command yet.**  Today a person or an agent reads the file and makes the changes in the layer; the config build then checks them like any other edit.

## How a click finds its value

Nothing on the page is tagged.  The config is indexed by its own words, and the clicked text is matched against that index (ignoring spacing, and matching Markdown by what it renders to).  Two consequences worth knowing:

- **A few words can match the wrong thing.**  "What it costs" is a heading in the app and also a column title in an explainer.  For short text the match is believed only when other text from the same entry is on the page too.  When it isn't, the suggestion is recorded as page text, and the edit window offers the setting as a second choice.
- **Values that never appear as themselves need a tag.**  A price renders as "$23 per terabyte", so the Details window's price carries `data-edit-path="services[slug=...].cost_model.price"`.  Add the attribute to any element whose text is computed from a single config value.

Text built from a template with placeholders (`{assistant}`), and computed text ("about $58/mo always on"), is recorded as page text.

## Limits

- The picker needs a pointer or a tap.  It can't be driven from the keyboard alone.
- It reads the config as built, so it can't tell which values come from your layer and which from the base.  The person applying the file decides where each change goes (your layer).
- It doesn't know who anyone is.  Any visitor can turn it on; all they can do is make a file.

Code: `src/lib/configEdits.js` (the logic, tested in `tests/configEdits.test.js`), `src/stores/editsStore.js`, `src/components/edits/`.
