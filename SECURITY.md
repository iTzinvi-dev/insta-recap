# Security policy

Insta Recap runs entirely in your browser. Your export is read with the File API, kept in memory and never uploaded, so the main risks are a file that makes the page misbehave, or code that sends data somewhere it shouldn't. The same applies to the agent engine (`engine/cli.js`) and to Wrapped links: a `#w=` link must never reach a server or analytics.

## Supported versions

Only the live site, [localhost:5180](http://localhost:5180), its agent engine at [localhost:5180/agent/insta-recap.mjs](http://localhost:5180/agent/insta-recap.mjs), and the `main` branch get fixes.

## Reporting a vulnerability

Please don't open a public issue. Report it privately through [GitHub's security advisories](https://github.com/iTzinvi-dev/insta-recap/security/advisories/new) with steps to reproduce it. Don't include real export data: describe the file or make a fake one instead.

Expect a reply within a week. Once it's fixed we'll credit you, unless you'd rather we didn't.
