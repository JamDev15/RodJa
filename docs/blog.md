# Blog posts

Each post is one Markdown file: `content/blog/<slug>.md`. The slug becomes the address, `/blog/<slug>`.

```
---
title: How to split the electric bill with submeters
description: One or two sentences for search results, 170 characters at most.
date: 2027-01-08
category: Bills and utilities
---
First paragraph...

## First heading
```

- **date** is the day it goes live, at 8:00 AM Philippine time (the site refreshes hourly). Until then nobody can see it on the site, so posts can be merged weeks ahead. One post every Friday.
- Categories so far: Collecting rent, Bills and utilities, Rules and contracts.
- Start headings at `##`. Tables, lists, links and `>` quotes work.
- Link to our own pages with `/tools/...`, `/features` or `/blog/...`. `npm test` fails if an internal link or header is wrong.

## Writing rules
- Plain English for busy landlords, with everyday Filipino words where natural (kuryente, tubig, paupahan). 400 to 700 words. Useful even to someone who never buys TenantHub.
- Never invent statistics, customers, quotes or laws. Check every rule or figure against a current source and link the best one, ideally a government page. If it can't be confirmed, say so or leave it out.
- Rules posts end with: "This is general information, not legal advice."
- Don't mention TenantHub's prices in posts, since they can change.
