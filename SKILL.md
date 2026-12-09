---
name: claude-recap
description: Use when the user says "claude recap", "/claude-recap", "claude wrapped", "my year with Claude", or wants a year-in-review of how they used Claude. Reads local Claude Code history plus a claude.ai export if given, reads their messages, writes short personal insights, and builds a one-file story page with share cards. Nothing is uploaded.
argument-hint: [folder with claude.ai export zips] [--year 2026] [--name <name>]
---

# Claude Recap

Builds a story-style year in review from the user's Claude history. The script does the counting. You do the reading: tagging chats with topics, and writing the short personal parts.

Everything goes in `~/claude-recap-output/` unless the user says otherwise. Below, `R` means this skill's folder. Never write output files inside `R`.

## 1. Check Node

`node --version` must be 18 or newer. If not, tell them to install Node LTS from nodejs.org and stop.

## 2. First pass: digest

```bash
node R/recap.mjs --name <name> [--export <folder with the export zips>] --digest ~/claude-recap-output/digest.md --no-open
```

`--export` is the folder holding the claude.ai export zips (conversations-000.zip, frames-000.zip, claude_code_cloud-000.zip and so on). Only pass it if the user gave you one. If they mention an export but no path, ask. Don't go looking through their Downloads.

## 3. Tag the chats (only if there's an export)

Read the "All chats" section at the end of the digest. Write `~/claude-recap-output/topics.json` as `{ "<uuid>": "<topic>" }`:

- 8 to 12 topics. Use the user's own project names where chat titles show them, and broad names for the rest (Placements & jobs, College & exams, Side projects).
- Untitled or one-off chats go to "Everyday life". It's left out of the project ranking.

Then run step 2 again with `--labels ~/claude-recap-output/topics.json` so the digest shows topics.

## 4. Write insights.json

Read the whole digest, then write `~/claude-recap-output/insights.json`. The page is visual, so every field is short. Respect the limits.

```json
{
  "theme": "midnight | paper | clay | signal",
  "archetype": { "name": "The ... (2 to 3 words)", "tagline": "under 10 words" },
  "facets": [{ "big": "a number from the data", "label": "what it counts, under 6 words", "line": "under 7 words" }],
  "talk": { "headline": "under 10 words", "facts": [{ "big": "number", "label": "under 5 words" }] },
  "signature": [["phrase", count]],
  "typos": ["up to 6 real typos from their messages"],
  "traits": { "curiosity": "", "drive": "", "intensity": "", "directness": "", "warmth": "", "steadiness": "" },
  "chapters": { "<month index, 0 = Jan>": "under 6 words" },
  "quotes": [{ "text": "their exact words, under 20 words", "date": "YYYY-MM-DD", "note": "under 7 words" }],
  "strengths": [{ "title": "2 to 3 words", "body": "under 7 words" }],
  "blindspots": [{ "title": "2 to 3 words", "body": "under 7 words" }],
  "letter": ["Hey <name>,", "2 short paragraphs, 60 words total", "Claude"],
  "predictions": ["3 calls for next year, under 10 words each"]
}
```

Use 3 facets, 3 talk facts, up to 6 signature phrases, 4 quotes, 3 strengths, 2 blind spots. Trait notes are under 8 words each.

Rules:

- Every number and claim must come from the digest. When you want a count the digest doesn't have (how often they say a word, say), count it with a quick script over the same data. Never guess.
- Quotes are their exact words, typos included. Pick lines that are funny or show who they are. Leave out anything about health, money amounts, family members' private matters, or other people by name.
- Chapter keys are 0-based months, and only for months that appear in the digest.
- Write like a friend who read their year: casual and specific, no em dashes, no filler.
- It's a playful read of what they did, never a diagnosis. Nothing clinical.
- Pick `theme` to fit them: midnight for night owls and grinders, paper for curious readers, clay for warm and steady types, signal for blunt operators.

## 5. Build

```bash
node R/recap.mjs --name <name> [--export <folder>] [--labels ~/claude-recap-output/topics.json] --insights ~/claude-recap-output/insights.json
```

It opens the page. Give a two-line teaser (hours and days active) without spoiling the personality, and tell them to start with sound and tap through.

If `coverage.partial` is true in the JSON, mention in one line that Claude Code keeps only 30 days of logs by default, and that `"cleanupPeriodDays": 400` in `~/.claude/settings.json` keeps a full year next time. Don't edit their settings unless asked.

## Privacy

The digest, topics and insights stay in `~/claude-recap-output/`. The page shows quotes and project names. The share cards show neither, so they're safe to post.
