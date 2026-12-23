# insta-recap

Your Instagram Wrapped, made from your own Instagram data export, on your own machine or by your own AI. It runs the same code as [localhost:5180](http://localhost:5180).

```bash
npx insta-recap instagram-export.zip
```

It prints your year's headline stats (type, texting age, number one chat, emoji, peak hour and more), saves `insta-recap-wrapped-<year>.html` (open it and press Play), and prints the link inside it, `http://localhost:5180/#w=…`, which plays your story cards. The link is about 4,000 characters: copy it whole, or just use the page. The data sits after `#`, which browsers never send to a server, and the page removes it from the address before anything else runs. Nothing reaches Insta Recap.

## Options

```bash
npx insta-recap part1.zip part2.zip          # an export split into several zips
npx insta-recap ./unzipped-export            # a folder works too
npx insta-recap export.zip --year 2025       # another year in the export
npx insta-recap export.zip --tz Asia/Colombo # your time zone (default: this machine's)
npx insta-recap export.zip --private         # friends' names as initials, no quoted messages, searches or places
npx insta-recap export.zip --out wrapped.html # where to save the page
npx insta-recap export.zip --json            # every number, as JSON
```

Anyone you send the link to sees that Wrapped, so use `--private` before sharing it. Photos don't fit in a link; for cards with your photos, drop the zip on [localhost:5180](http://localhost:5180).

Needs Node.js 20 or newer. One file, no dependencies.

## In Claude, Cursor and other AI apps

`npx -y insta-recap mcp` runs it as an MCP server (stdio) with three tools: `instagram_wrapped`, `instagram_wrapped_years` and `instagram_export_guide`. The Wrapped page is saved and opened on your machine.

```json
{ "mcpServers": { "insta-recap": { "command": "npx", "args": ["-y", "insta-recap", "mcp"] } } }
```

Claude Code: `/plugin install insta-recap --marketplace iTzinvi-dev/insta-recap`

## As a library

```js
import { wrapped, readExport, yearsIn, summarize } from 'insta-recap';

const w = await wrapped(['instagram-export.zip'], { tz: 'Asia/Kolkata', private: false });
w.highlights; // type, texting age, top chat, emoji, peak hour, likes, messages…
w.summary;    // every number the cards use (JSON)
w.link;       // http://localhost:5180/#w=…
w.page;       // HTML with a Play button
```

Reads JSON and HTML exports, zips (lazily), split zips and folders, and fixes Instagram's garbled text encoding. No network requests. Types included.

## Get your export

Instagram → Settings and activity → Accounts Centre → Your information and permissions → Export your information → Create export → Export to device. Pick **Format: JSON** (HTML works too), **Date range: Last year** or **All time**, **Media quality: Low**. Full guide: [localhost:5180/instagram-data-export](http://localhost:5180/instagram-data-export/)

## For AI agents

If a person gives you their export and you can run Node, run this instead of working out stats yourself, so the numbers match the cards. Give them the saved page file; never retype the link, since a single dropped character breaks it. Never send the export to any other service. More: [localhost:5180/SKILL.md](http://localhost:5180/SKILL.md)

Source: [github.com/iTzinvi-dev/insta-recap](https://github.com/iTzinvi-dev/insta-recap) (`engine/cli.js`). MIT. Not affiliated with Instagram or Meta.
