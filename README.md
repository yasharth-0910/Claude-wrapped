# Claude Wrapped

Your year with Claude, as a story you tap through.

It reads your Claude Code history and your claude.ai export, counts everything that's worth counting, and then (when you run it as a Claude Code skill) Claude reads a sample of your messages and writes the personal bits: your archetype, a word for every month, your best lines, and a short note at the end.

Everything runs on your machine. Nothing is uploaded, and the page itself makes no network requests.

## What you get

About 30 full-screen cards, each with its own color:

| Part | Cards |
|---|---|
| The year | a ring cover with one spoke per day, first words of the year, attendance calendar, guess-your-hours, hours, your week as a heatmap |
| The work | words written, top projects, the year as a bar chart of seasons, chapter list, your longest conversation, models, tools, skills, scheduled routines |
| How you talk | questions vs commands vs hedges, I / we / you, your signature phrases, typos, mood across the year, early-year you vs you lately |
| The fun | biggest day, the receipts |
| You | quotes, three trait cards to flip, a six-trait radar, strengths and things to watch, hold-to-reveal archetype, your year in three numbers |
| The end | artifacts made, API value (Claude Code), a note from Claude, three predictions, share cards |

Cards only show up when there's data for them.

## How it plays

- It auto-advances like a story. Tap right or left to skip, hold anywhere to pause, swipe, or use the arrow keys. Space pauses, M toggles sound.
- Your personality picks one of four editions: midnight, paper, clay or signal. Each has six color scenes. Force one with `?theme=clay` in the URL.
- There's a soundtrack generated in the browser from your year: the rhythm comes from your busiest hours, and it builds toward the reveal. It's off unless you start with sound.
- Share cards come in three styles (stats, ring, personality) and four colors, at 1080x1920. They never show your messages, chat titles or project names.

## Install

You need [Node](https://nodejs.org) 18 or newer, and Claude Code if you want the personal parts.

```bash
git clone https://github.com/yasharth-0910/Claude-wrapped ~/.claude/skills/claude-recap
```

Then open Claude Code and type `/claude-recap`. Claude runs the steps in `SKILL.md`: scan, tag your chats by topic, read, write, build.

## Add your claude.ai chats

Your Claude Code history is already on your computer. For the app:

1. On claude.ai or the desktop app, go to Settings > Privacy > Export data.
2. You'll get an email with links. Download every zip right away, since the links expire.
3. Put the zips in one folder and tell Claude where it is, or pass `--export <folder>`.

## Run it by hand

Without Claude you get the numbers and charts, but not the written parts.

```bash
node recap.mjs --name Alex --export ~/Downloads/claude-export
```

| Flag | What it does |
|---|---|
| `--name <name>` | name on the cover |
| `--export <folder>` | folder with your claude.ai export zips |
| `--labels topics.json` | `{ chatUuid: topic }`, so chats get grouped into projects |
| `--insights insights.json` | the written parts (format in `SKILL.md`) |
| `--digest digest.md` | writes the sample Claude reads before writing insights |
| `--year 2025` | a different year |
| `--out <folder>` | where the page goes (default `~/claude-recap-output`) |
| `--no-open` | don't open the browser |

## How the numbers work

- **Hours** are wall-clock minutes with activity. Idle gaps over 10 minutes are dropped, and parallel sessions count once.
- **Language stats** only use messages under 150 words, so pasted resumes and logs don't skew them. Links, paths and terminal output are stripped first.
- **Traits** are six scores from what you did: topic spread, questions, streaks, late nights, commands vs hedges, please and thanks, frustration words. It's a playful read, not a diagnosis.
- **Value** uses Anthropic's API list prices on your Claude Code token counts, priced per response, with cache writes and web search counted separately. It isn't what you paid.

Claude Code deletes sessions older than 30 days by default. To keep a full year for next time, add this to `~/.claude/settings.json`:

```json
{ "cleanupPeriodDays": 400 }
```

## Privacy

- Everything is read locally and written to `~/claude-recap-output/`, outside this folder.
- The page shows your quotes and project names, so treat it like a private file. Share the card instead.
- `.gitignore` blocks recap pages, digests, insights and export zips, in case you run it from inside a clone.

## Credits

- Inspired by [nateherkai/claude-wrapped](https://github.com/nateherkai/claude-wrapped). This is a separate project, written from scratch.
- Fonts: [Bricolage Grotesque](https://github.com/ateliertriay/bricolage), [Instrument Serif](https://github.com/Instrument/instrument-serif) and [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), all under the SIL Open Font License (see `fonts/OFL.txt`).
- An unofficial fan project. Not affiliated with Anthropic or Spotify.

## License

MIT
