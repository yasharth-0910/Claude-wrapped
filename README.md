# Claude Wrapped

**Your year with Claude, told like a story.** Hours, streaks, the projects that ate your time, how you talk to Claude, and the kind of Claude user you are, as about 30 tap-through cards and a card you can post.

![Five cards from Claude Wrapped: the year ring cover, a month-by-month chart, the receipts, trait cards and the personality reveal](docs/screenshots/hero.webp)

<sub>All screenshots use a made-up sample year for "Alex". Yours will show your own numbers.</sub>

Everything runs on your computer. Nothing is uploaded, and the page it makes doesn't load anything from the internet.

---

## Quick start

You need [Node.js](https://nodejs.org) 18 or newer and [Claude Code](https://claude.com/claude-code). Check Node with `node --version`.

**1. Install it as a Claude Code skill**

Mac or Linux:

```bash
git clone https://github.com/yasharth-0910/Claude-wrapped ~/.claude/skills/claude-recap
```

Windows (PowerShell):

```powershell
git clone https://github.com/yasharth-0910/Claude-wrapped "$env:USERPROFILE\.claude\skills\claude-recap"
```

**2. Run it**

Open a new Claude Code session and type:

```
/claude-recap
```

Claude reads your history, writes the personal parts, builds the page and opens it in your browser. Hit **Start with sound** and tap through.

**3. (Optional) Add your claude.ai chats**

Your Claude Code history is already on your computer. To include your app chats too, see [Add your claude.ai chats](#add-your-claudeai-chats) below, then run:

```
/claude-recap use my export at ~/Downloads/claude-export
```

That's it. Your page is saved in `~/claude-recap-output/`.

---

## What's inside

<table>
<tr>
<td align="center" width="25%"><img src="docs/screenshots/days.webp" width="190"><br><sub><b>Attendance</b><br>every day you showed up</sub></td>
<td align="center" width="25%"><img src="docs/screenshots/guess.webp" width="190"><br><sub><b>Quick guess</b><br>guess your hours first</sub></td>
<td align="center" width="25%"><img src="docs/screenshots/hours.webp" width="190"><br><sub><b>Time served</b><br>hours, workdays, longest run</sub></td>
<td align="center" width="25%"><img src="docs/screenshots/rhythm.webp" width="190"><br><sub><b>Your week</b><br>busiest hour, as a heatmap</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/seasons.webp" width="190"><br><sub><b>Seasons</b><br>hours per month, by project</sub></td>
<td align="center"><img src="docs/screenshots/models.webp" width="190"><br><sub><b>Leading role</b><br>your top model</sub></td>
<td align="center"><img src="docs/screenshots/voice.webp" width="190"><br><sub><b>How you talk</b><br>questions, commands, hedges</sub></td>
<td align="center"><img src="docs/screenshots/words.webp" width="190"><br><sub><b>Your words</b><br>phrases only you say</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/receipts.webp" width="190"><br><sub><b>The receipts</b><br>every please and Esc</sub></td>
<td align="center"><img src="docs/screenshots/traits.webp" width="190"><br><sub><b>Trait cards</b><br>tap to flip</sub></td>
<td align="center"><img src="docs/screenshots/verdict.webp" width="190"><br><sub><b>The verdict</b><br>hold to reveal</sub></td>
<td align="center"><img src="docs/screenshots/portrait.webp" width="190"><br><sub><b>You in three numbers</b><br>written by Claude</sub></td>
</tr>
</table>

Also in there: your first message of the year, top projects, a chapter list, your longest conversation, tools and skills, your mood across the year, early-year you vs you lately, your biggest day, quotes from your own messages, a six-trait radar, strengths and things to watch, scheduled routines, artifacts, API value, a short note from Claude, and three predictions for next year.

Cards only show up when there's data for them.

### Four editions

Your personality picks the colors. Every card in an edition gets its own color scene.

<table>
<tr>
<td align="center"><img src="docs/screenshots/edition-midnight.webp" width="170"><br><sub>midnight</sub></td>
<td align="center"><img src="docs/screenshots/edition-paper.webp" width="170"><br><sub>paper</sub></td>
<td align="center"><img src="docs/screenshots/edition-clay.webp" width="170"><br><sub>clay</sub></td>
<td align="center"><img src="docs/screenshots/edition-signal.webp" width="170"><br><sub>signal</sub></td>
</tr>
</table>

To try another one, add `?theme=clay` (or `paper`, `signal`, `midnight`) to the end of the page's address.

### Share cards

The last card makes a 1080x1920 image in three styles and four colors. It never shows your messages, chat titles or project names, so it's safe to post.

<table>
<tr>
<td align="center"><img src="docs/screenshots/card-stats.webp" width="200"><br><sub>stats</sub></td>
<td align="center"><img src="docs/screenshots/card-ring.webp" width="200"><br><sub>ring</sub></td>
<td align="center"><img src="docs/screenshots/card-self.webp" width="200"><br><sub>personality</sub></td>
</tr>
</table>

---

## Controls

| Do this | To |
|---|---|
| Tap the right side, or press → | next card |
| Tap the left side, or press ← | previous card |
| Swipe left or right | next or previous |
| Hold anywhere, or press Space | pause |
| Press M, or tap the speaker | sound on or off |

Cards move on by themselves, like stories. The quiz, the trait cards and the reveal wait for you.

The soundtrack is made in your browser from your own year: its rhythm comes from the hours you're most active. It stays off unless you start with sound.

---

## Add your claude.ai chats

1. Open claude.ai or the Claude desktop app and go to **Settings → Privacy → Export data**. You can't do this from the phone apps.
2. You'll get an email with download links. **Download every zip right away**, because the links expire within a day and may only work once.
3. Put all the zips in one folder, for example `~/Downloads/claude-export`. You don't need to unzip them.
4. Run `/claude-recap use my export at ~/Downloads/claude-export`.

On Team and Enterprise plans, an owner may need to turn exports on first.

---

## Run it without Claude

You can run the script directly. You get all the numbers and charts, but not the parts Claude writes (personality, quotes, the note, predictions).

```bash
cd ~/.claude/skills/claude-recap
node recap.mjs --name Alex --export ~/Downloads/claude-export
```

| Flag | What it does |
|---|---|
| `--name <name>` | name on the cover |
| `--export <folder>` | folder with your claude.ai export zips |
| `--year 2025` | a different year (defaults to this one) |
| `--out <folder>` | where to save the page (default `~/claude-recap-output`) |
| `--no-open` | don't open the browser |
| `--labels topics.json` | group chats into projects (`{ chatUuid: topic }`) |
| `--insights insights.json` | the written parts (format in `SKILL.md`) |
| `--digest digest.md` | write the sample of messages Claude reads first |

---

## Troubleshooting

**It only covers the last month.** Claude Code deletes sessions older than 30 days by default. Nothing can bring old ones back, but you can keep a full year from now on by adding this to `~/.claude/settings.json`:

```json
{ "cleanupPeriodDays": 400 }
```

**"no prompts found".** There's no Claude Code history for that year on this computer, and no export was given. Pass `--export` with your claude.ai zips, or try `--year` with last year.

**`node: command not found`.** Install Node LTS from [nodejs.org](https://nodejs.org), then open a new terminal.

**My export link stopped working.** The links expire fast. Request a new export from Settings → Privacy.

**No sound.** Browsers only allow sound after you tap something. Use **Start with sound** on the first card, or tap the speaker.

---

## How the numbers work

- **Hours** count wall-clock minutes with activity. Gaps longer than 10 minutes are dropped, and parallel sessions count once.
- **How you talk** only looks at messages under 150 words, so pasted resumes and logs don't skew it. Links, file paths and terminal output are stripped out first.
- **Traits** are six scores built from what you did: topic spread, questions, streaks, late nights, commands vs hedges, please and thank you, frustration words. It's a playful read, not a diagnosis.
- **API value** prices your Claude Code tokens at Anthropic's list prices, one response at a time, with cache writes and web search counted separately. It isn't what you paid.
- **The personal parts** (archetype, quotes, the note) are written by Claude after it reads a sample of your messages. The skill tells it to use only real numbers and exact quotes, and to leave out anything about health, money or other people.

---

## Privacy

- It reads `~/.claude/projects` and the export folder you point it at, and nothing else.
- Everything it writes goes to `~/claude-recap-output/`, outside this folder.
- The page shows your quotes and project names, so treat it like a private file. Share the card instead.
- `.gitignore` blocks recap pages, digests, insights and export zips, in case you run it from inside a clone.

---

## Credits

- Inspired by [nateherkai/claude-wrapped](https://github.com/nateherkai/claude-wrapped). This is a separate project, written from scratch.
- Fonts: [Bricolage Grotesque](https://github.com/ateliertriay/bricolage), [Instrument Serif](https://github.com/Instrument/instrument-serif) and [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), under the SIL Open Font License (`fonts/OFL.txt`).
- An unofficial fan project, not affiliated with Anthropic or Spotify.

## License

MIT
