#!/usr/bin/env node
// claude-recap: reads your local Claude Code history (and optionally a claude.ai
// export) and builds a one-file story page of your year. Read-only, no network.
//
// usage: node recap.mjs [--year 2026] [--name <your name>]
//          [--export <folder with the claude.ai export zips>] [--chat <conversations zip|json>]
//          [--labels topics.json] [--insights insights.json] [--digest digest.md]
//          [--out <folder>] [--no-open]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------------- args ----------------
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const flag = k => argv.includes(k);
const home = p => p && p.replace(/^~(?=$|[\\/])/, os.homedir());
const YEAR = Number(opt('--year', new Date().getFullYear()));
const NAME = opt('--name', os.userInfo().username || 'you');
const EXPORT = home(opt('--export', null));
let CHAT = home(opt('--chat', null));
const LABELS = home(opt('--labels', null));
const INSIGHTS = home(opt('--insights', null));
const DIGEST = home(opt('--digest', null));
const OUT = path.resolve(home(opt('--out', path.join(os.homedir(), 'claude-recap-output'))));
const CONFIG = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const ROOT = home(opt('--root', path.join(CONFIG, 'projects')));
const log = (...a) => process.stderr.write(a.join(' ') + '\n');

// ---------------- helpers ----------------
const GAP = 10 * 60 * 1000;            // idle gaps longer than this don't count as active time
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
const words = s => (s.match(/\S+/g) || []).length;
const top = (o, n = 99) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
const clamp = x => Math.max(0, Math.min(1, x || 0));
const median = a => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
const Y0 = new Date(YEAR, 0, 1).getTime();
const Y1 = new Date(YEAR + 1, 0, 1).getTime();
const inYear = t => t >= Y0 && t < Y1;

const LANGS = {
  ts: 'TypeScript', tsx: 'TypeScript', js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript',
  py: 'Python', ipynb: 'Python', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', swift: 'Swift', c: 'C', h: 'C',
  cpp: 'C++', cc: 'C++', hpp: 'C++', cs: 'C#', php: 'PHP', rb: 'Ruby', dart: 'Dart', lua: 'Lua', r: 'R',
  html: 'HTML', css: 'CSS', scss: 'CSS', md: 'Markdown', mdx: 'Markdown', tex: 'LaTeX', json: 'JSON', yaml: 'YAML',
  yml: 'YAML', toml: 'TOML', sql: 'SQL', sh: 'Shell', bash: 'Shell', ps1: 'PowerShell', vue: 'Vue', svelte: 'Svelte',
};

// What a session was about, guessed from its first few prompts. Highest keyword count wins.
const GENRES = [
  ['Building things', /\b(build|create|make|add|implement|feature|app|page|component|ui|frontend|backend|api|endpoint|website)\b/g],
  ['Fixing bugs', /\b(bug|error|fix|broken|crash|fail(s|ing)?|traceback|exception|not working|doesn'?t work|issue|debug)\b/g],
  ['Learning', /\b(explain|what is|how does|why does|understand|teach|learn|concept|walk me through|notes)\b/g],
  ['Writing', /\b(write|rewrite|draft|resume|cv|email|readme|report|essay|cover letter|post|message)\b/g],
  ['Data & ML', /\b(data|dataset|model|train|csv|pandas|plot|chart|analy[sz]e|accuracy|benchmark|inference)\b/g],
  ['Setup & DevOps', /\b(install|setup|set up|config|deploy|docker|env|path|git|github|ci|server)\b/g],
  ['Cleanup', /\b(refactor|clean ?up|rename|simplify|restructure|organi[sz]e|tidy|remove)\b/g],
  ['Testing & review', /\b(test|tests|review|audit|verify|check|lint|coverage|pr)\b/g],
];
const genreOf = t => {
  let best = 'Everything else', n = 0;
  for (const [g, re] of GENRES) { const m = t.toLowerCase().match(re); if (m && m.length > n) { n = m.length; best = g; } }
  return best;
};

// Claude Code's own commands, so they don't show up as "your" slash commands.
const BUILTIN = new Set('clear compact model config help resume login logout cost status exit quit memory permissions doctor init mcp hooks agents context usage rewind effort fast vim theme terminal-setup ide add-dir export bug feedback release-notes statusline upgrade plugin plugins output-style todos tasks bashes privacy-settings rename stats insights loop sandbox btw copy skills remote-control install-github-app review security-review pr-comments'.split(' '));

// ---------------- word lists for the language analysis ----------------
// Small, hand-picked lists in the spirit of Pennebaker's LIWC. Counted only on prompts in the
// person's own voice (under 150 words), so pasted resumes and logs don't skew them.
const set = s => new Set(s.split(' '));
const W = {
  i: set("i i'm im me my mine myself i've ive i'll ill i'd"),
  we: set("we us our ours let's lets we're were"),
  you: set("you your yours you're youre u ur yourself"),
  certain: set('definitely exactly sure must always never obviously clearly certainly absolutely confirm'),
  hedge: set('maybe perhaps probably might possibly kinda sorta guess idk unsure somewhat'),
  pos: set('love great perfect awesome nice amazing cool good best beautiful excellent wow brilliant thanks thank yay finally works worked yes yess yesss'),
  neg: set("wrong bad hate annoying annoyed stuck worst broken stupid useless terrible confused frustrated frustrating fail failed failing ugh bruh wtf damn nope why"),
  hing: set('yaar yar bhai bro kya kyu kyun hai hain nahi nhi kar karo karna haan accha acha achha bhi toh mujhe mera meri kaise abhi matlab theek thik sahi chalo bas arre bata batao dekh dekho kuch kaun kab wala wali hoga ho gaya gya lekin aur'),
  cmd: set('make fix write give create add build tell explain check do help update change remove show find draft rewrite generate convert list compare review solve plan summarize summarise translate analyze analyse improve design implement set run open read use put send let'),
  stop: set("the a an and or but if then of to in on at for with from by as is are was were be been being it its this that these those there here i me my we our you your he she they them his her their what which who whom how why when where can could would should will shall may might must do does did done have has had not no yes so too very just also than more most some any all each every other such only own same about into over under again further once up down out off above below between both few nor now one two three get got make made need want like know think see use using used please thanks thank pls ok okay hi hello hey give tell let also im i'm it's don't dont can't cant i'll ill i've ive what's whats that's thats there's theres u ur yeah yes no right well still even much many really something anything thing things way lot bit sure going go want wants wanted need needs new old good better best first last next back time year day today now then"),
};
const IMPERATIVE_START = W.cmd;

// ---------------- model names + prices (USD per million tokens, platform.claude.com, Dec 2026) ----------------
function prettyModel(id) {
  const m = id.match(/claude-(?:(\d+)-(\d+)-)?(opus|sonnet|haiku|fable|mythos)(?:-(\d+)(?:-(\d{1,2}))?)?/i);
  if (!m) return { name: id, family: 'other', ver: 0 };
  const family = m[3].toLowerCase();
  const ver = m[1] ? Number(`${m[1]}.${m[2]}`) : Number(`${m[4] || 0}.${m[5] && m[5].length <= 2 && !m[5].startsWith('0') ? m[5] : 0}`);
  return { name: `${family[0].toUpperCase()}${family.slice(1)} ${String(ver).replace(/\.0$/, '')}`, family, ver };
}
// Returns [input, output, 5m cache write, 1h cache write, cache read].
// promptTokens matters only for Haiku 5.5, which costs more past 100K prompt tokens per request.
function price(family, v, promptTokens = 0) {
  switch (family) {
    case 'fable': case 'mythos': return v >= 5.2 ? [8, 40, 10, 16, 0.2] : v >= 5.1 ? [10, 50, 12.5, 20, 0.25] : [10, 50, 12.5, 20, 1];
    case 'opus': return v >= 5.5 ? [4, 20, 5, 8, 0.2] : v >= 4.5 ? [5, 25, 6.25, 10, 0.5] : [15, 75, 18.75, 30, 1.5];
    case 'sonnet': return v >= 5.5 ? [2, 10, 2.5, 4, 0.1] : v >= 5 ? [2, 10, 2.5, 4, 0.2] : [3, 15, 3.75, 6, 0.3];
    case 'haiku':
      if (v >= 5.5) return promptTokens > 100000 ? [0.5, 2.5, 0.625, 1, 0.05] : [0.1, 0.5, 0.125, 0.2, 0.01];
      return v >= 4.5 ? [1, 5, 1.25, 2, 0.1] : [0.8, 4, 1, 1.6, 0.08];
    default: return [3, 15, 3.75, 6, 0.3];
  }
}
// Cost of one API response, priced on its own like the real bill.
function costOf(model, u) {
  const pm = prettyModel(model);
  const cw = u.cache_creation_input_tokens || 0;
  const cw1h = Math.min(cw, u.cache_creation?.ephemeral_1h_input_tokens || 0);
  const cr = u.cache_read_input_tokens || 0, inp = u.input_tokens || 0;
  const [pi, po, p5, p1, pr] = price(pm.family, pm.ver, inp + cw + cr);
  return (inp * pi + (u.output_tokens || 0) * po + (cw - cw1h) * p5 + cw1h * p1 + cr * pr) / 1e6;
}

// ---------------- aggregate ----------------
const A = {
  models: {}, tools: {}, skills: {}, slash: {}, mcp: {}, langs: {},
  hours: Array(24).fill(0), week: Array.from({ length: 7 }, () => Array(24).fill(0)),
  days: {},                // YYYY-MM-DD -> { prompts, minutes, projects, pmin, pos, neg }
  sessions: [],
  prompts: 0, promptWords: 0, claudeWords: 0, replies: 0,
  please: 0, thanks: 0, sorry: 0, bruh: 0, caps: 0, questions: 0, interrupts: 0, rightAgain: 0, pushback: 0,
  linesWritten: 0, commits: 0, subagents: 0, webSearches: 0, serverSearches: 0,
  firstPrompt: null, longestPrompt: null,
  chat: null, artifacts: null, routines: null,
};
const wall = new Uint8Array(Math.ceil((Y1 - Y0) / 60000)); // minutes in the year when anything was happening
const markWall = (from, to) => { for (let i = Math.max(0, (from - Y0) / 6e4 | 0), j = Math.min(wall.length - 1, (to - Y0) / 6e4 | 0); i <= j; i++) wall[i] = 1; };
const day = k => (A.days[k] ||= { prompts: 0, minutes: 0, projects: {}, pmin: {}, pos: 0, neg: 0 });
const seenMsg = new Set();
const filesTouched = new Set();
const P = [];            // one compact record per prompt, for then-vs-now and the digest
const replyGaps = [];    // seconds between Claude's reply and your next message
const L = { voice: 0, tokens: 0, i: 0, we: 0, you: 0, certain: 0, hedge: 0, cmd: 0, q: 0, pos: 0, neg: 0, hing: 0, hingPrompts: 0, stretch: 0, exclaim: 0, lower: 0, vocab: {}, stretched: {}, hingWords: {} };

// Everything we learn from one prompt. `topic` is the project folder or the chat's topic.
function notePrompt(t, ts, topic, source) {
  const d = new Date(ts), dk = dayKey(d), w = words(t), low = t.toLowerCase();
  A.prompts++; A.promptWords += w;
  const dd = day(dk); dd.prompts++; inc(dd.projects, topic);
  A.hours[d.getHours()]++; A.week[d.getDay()][d.getHours()]++;
  const please = /\b(please|pls|plz)\b/.test(low), thanks = /\b(thanks|thank you|thx|ty)\b/.test(low);
  if (please) A.please++;
  if (thanks) A.thanks++;
  if (/\b(sorry|my bad)\b/.test(low)) A.sorry++;
  if (/\b(bruh|wtf|ugh+|damn|ffs)\b/.test(low)) A.bruh++;
  if (/\b(still (not|broken|doesn'?t|failing|wrong)|that'?s wrong|not what i (asked|wanted)|try again|you broke|again wrong)\b/.test(low)) A.pushback++;
  const q = t.includes('?'); if (q) A.questions++;
  const letters = t.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 12 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.75) A.caps++;

  const rec = { ts, w, topic, please: please || thanks, q, night: d.getHours() >= 23 || d.getHours() < 5, hing: false, cmd: false, voice: w <= 150, text: w <= 150 ? t.replace(/\s+/g, ' ').slice(0, 220) : null, source };
  if (rec.voice) {
    L.voice++;
    // drop links, paths, emails and terminal prompts so pasted output doesn't look like your vocabulary
    const clean = low.replace(/https?:\/\/\S+|www\.\S+|\S+@\S+|\S*[\/\\]\S*|\S+\.(com|io|ai|py|js|ts|md|json|zip)\b/g, ' ');
    const me = NAME.toLowerCase();
    const toks = (clean.match(/[a-z']+/g) || []).filter(k => !k.startsWith(me) && !me.startsWith(k + 's'));
    L.tokens += toks.length;
    let hing = 0, pos = 0, neg = 0;
    for (const k of toks) {
      if (W.i.has(k)) L.i++; else if (W.we.has(k)) L.we++; else if (W.you.has(k)) L.you++;
      if (W.certain.has(k)) L.certain++;
      if (W.hedge.has(k)) L.hedge++;
      if (W.pos.has(k)) pos++;
      if (W.neg.has(k)) neg++;
      if (W.hing.has(k)) { hing++; inc(L.hingWords, k); }
      if (/([a-z])\1{2,}/.test(k) && !/^(www|ieee|iii|xxx|zzz)/.test(k)) { L.stretch++; inc(L.stretched, k); }
      if (k.length >= 3 && k.length <= 18 && !W.stop.has(k) && !W.hing.has(k) && !/^\d/.test(k)) inc(L.vocab, k);
    }
    if (/\b(i think|not sure|i guess|kind of|sort of)\b/.test(low)) L.hedge++;
    L.pos += pos; L.neg += neg; dd.pos += pos; dd.neg += neg;
    L.hing += hing; if (hing >= 2 || (hing && toks.length < 8)) { L.hingPrompts++; rec.hing = true; }
        const FILLER = /^(ok|okay|now|so|also|and|then|hey|bro|please|pls|plz|yes|no|great|nice|perfect|cool|good|alright|right|just|first|next|hmm|haan|accha)$/;
    const lead = toks.find(k => !FILLER.test(k));
    if (lead && IMPERATIVE_START.has(lead)) { L.cmd++; rec.cmd = true; }
    if (q) L.q++;
    if (/!/.test(t)) L.exclaim++;
    if (letters.length > 10 && t === low) L.lower++;
  }
  P.push(rec);
  const snip = t.replace(/\s+/g, ' ').slice(0, 180);
  if (!A.firstPrompt || ts < A.firstPrompt.ts) A.firstPrompt = { ts, text: snip, project: topic };
  if (!A.longestPrompt || w > A.longestPrompt.words) A.longestPrompt = { ts, words: w };
  return w;
}

// Pulls the human-typed text out of a Claude Code user message. null for tool results and system noise.
function humanText(c) {
  if (typeof c === 'string') return c;
  if (!Array.isArray(c)) return null;
  if (c.some(b => b && b.type === 'tool_result')) return null;
  const parts = c.filter(b => b && b.type === 'text' && typeof b.text === 'string' && !b.text.trimStart().startsWith('<system-reminder>')).map(b => b.text);
  return parts.length ? parts.join('\n') : null;
}

const projectOf = cwd => cwd ? path.basename(cwd.split(/[\\/]\.claude[\\/]worktrees[\\/]/)[0]) || null : null;

async function scanFile(file) {
  const sub = /[\\/]subagents[\\/]/.test(file);
  const S = { cwd: null, start: 0, end: 0, last: 0, lastReply: 0, active: 0, text: '', tp: 0, days: new Set(), dmin: {}, prompts: [] };
  const touch = ts => {
    if (!inYear(ts)) return false;
    if (!S.start || ts < S.start) S.start = ts;
    if (ts > S.end) S.end = ts;
    if (S.last && ts > S.last) {
      const add = Math.min(ts - S.last, GAP);
      S.active += add;
      if (!sub) { const k = dayKey(new Date(ts)); day(k).minutes += add / 6e4; inc(S.dmin, k, add / 6e4); markWall(ts - add, ts); }
    }
    if (ts > S.last) S.last = ts;
    return true;
  };

  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.includes('"type":"user"') && !line.includes('"type":"assistant"')) continue;
    // Tool results can be huge and only their timestamp matters here.
    if (line.includes('"tool_result"') && !line.includes('"type":"assistant"')) {
      const m = line.match(/"timestamp":"([^"]+)"/);
      if (m) touch(Date.parse(m[1]));
      if (line.includes('[Request interrupted by user')) A.interrupts++;
      continue;
    }
    let o; try { o = JSON.parse(line); } catch { continue; }
    const ts = Date.parse(o.timestamp);
    if (!ts || !touch(ts)) continue;
    if (!S.cwd && o.cwd) S.cwd = o.cwd;
    const sidechain = sub || o.isSidechain;

    if (o.type === 'assistant') {
      const m = o.message || {};
      if (!m.model || m.model === '<synthetic>') continue;
      if (!sidechain) S.lastReply = ts;
      const id = m.id || o.uuid;
      if (!seenMsg.has(id)) {
        seenMsg.add(id);
        const u = m.usage || {};
        const r = (A.models[m.model] ||= { msgs: 0, input: 0, output: 0, cr: 0, cw: 0, usd: 0 });
        r.msgs++; r.usd += costOf(m.model, u);
        r.input += u.input_tokens || 0; r.output += u.output_tokens || 0;
        r.cr += u.cache_read_input_tokens || 0; r.cw += u.cache_creation_input_tokens || 0;
        A.serverSearches += u.server_tool_use?.web_search_requests || 0;
        if (!sidechain) A.replies++;
      }
      for (const b of Array.isArray(m.content) ? m.content : []) {
        if (b.type === 'text' && typeof b.text === 'string') {
          A.claudeWords += words(b.text);
          if (/you'?re (absolutely|completely|totally) right/i.test(b.text)) A.rightAgain++;
        } else if (b.type === 'tool_use') {
          const n = b.name || '?', inp = b.input || {};
          if (n.startsWith('mcp__')) { inc(A.mcp, n.split('__')[1] || 'mcp'); inc(A.tools, 'MCP'); } else inc(A.tools, n);
          if (n === 'Skill' && inp.skill) inc(A.skills, String(inp.skill).replace(/^\//, ''));
          if (n === 'Task' || n === 'Agent') A.subagents++;
          if (n === 'WebSearch') A.webSearches++;
          if (n === 'Bash' && typeof inp.command === 'string' && /\bgit\b[^\n]*\bcommit\b/.test(inp.command)) A.commits++;
          const fp = inp.file_path || inp.notebook_path;
          if (typeof fp === 'string' && /^(Edit|Write|MultiEdit|NotebookEdit|Read)$/.test(n)) {
            const ext = path.extname(fp).slice(1).toLowerCase();
            if (LANGS[ext]) inc(A.langs, LANGS[ext], n === 'Read' ? 1 : 3);
            if (n !== 'Read' && filesTouched.size < 2e5) filesTouched.add(fp);
          }
          if (n === 'Write' && typeof inp.content === 'string') A.linesWritten += inp.content.split('\n').length;
          if (n === 'Edit' && typeof inp.new_string === 'string') A.linesWritten += inp.new_string.split('\n').length;
        }
      }
      continue;
    }

    // a user line
    if (sidechain || o.isMeta || o.isCompactSummary) continue;
    const raw = humanText(o.message?.content);
    if (!raw) continue;
    let t = raw.trim();
    if (!t) continue;
    if (t.startsWith('[Request interrupted by user')) { A.interrupts++; continue; }
    if (/^(<local-command|Caveat:|<task-notification|<bash-|<user-memory|This session is being continued)/.test(t)) continue;
    const cmd = t.match(/<command-name>\s*\/?([^<\s]+)\s*<\/command-name>/);
    if (cmd) {
      if (!BUILTIN.has(cmd[1])) inc(A.slash, cmd[1]);
      const args = t.match(/<command-args>([\s\S]*?)<\/command-args>/);
      t = (args && args[1].trim()) || '/' + cmd[1];
    } else if (t.startsWith('<')) continue;
    if (S.lastReply && ts - S.lastReply < 30 * 60000) replyGaps.push((ts - S.lastReply) / 1000);
    S.prompts.push([t, ts]);
    S.days.add(dayKey(new Date(ts)));
    if (S.tp < 3) { S.text += ' ' + t.slice(0, 1500); S.tp++; }
  }

  if (sub || !S.start || !S.prompts.length) return;
  // The project name is only known once the session's cwd shows up, so prompts are noted at the end.
  const project = projectOf(S.cwd) || path.basename(path.dirname(file)).replace(/^-+/, '').split('-').pop() || 'unknown';
  for (const [t, ts] of S.prompts) notePrompt(t, ts, project, 'code');
  for (const [k, m] of Object.entries(S.dmin)) inc(day(k).pmin, project, m);
  A.sessions.push({ project, start: S.start, end: S.end, min: S.active / 6e4, prompts: S.prompts.length, genre: genreOf(S.text) });
}

function walk(dir, out = []) {
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.jsonl')) out.push(p);
  }
  return out;
}

// ---------------- claude.ai export ----------------
function readZipEntry(file, want) {
  const buf = fs.readFileSync(file);
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('not a zip file');
  let n = buf.readUInt16LE(e + 10), p = buf.readUInt32LE(e + 16);
  for (let i = 0; i < n && buf.readUInt32LE(p) === 0x02014b50; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), loc = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nl).toString('utf8');
    if (want.test(name)) {
      const s = loc + 30 + buf.readUInt16LE(loc + 26) + buf.readUInt16LE(loc + 28);
      const raw = buf.subarray(s, s + csize);
      return method === 0 ? raw : zlib.inflateRawSync(raw);
    }
    p += 46 + nl + xl + cl;
  }
  return null;
}

// Reads a named json file from a zip, a folder, or the file itself.
function loadJson(input, base) {
  const p = path.resolve(input);
  const want = new RegExp(`(^|/)${base.replace('.', '\\.')}$`);
  if (fs.statSync(p).isDirectory()) {
    const stack = [p];
    while (stack.length) {
      const d = stack.pop();
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) stack.push(f); else if (e.name === base) return JSON.parse(fs.readFileSync(f, 'utf8'));
      }
    }
    throw new Error(`no ${base} in ${p}`);
  }
  if (/\.zip$/i.test(p)) {
    const b = readZipEntry(p, want);
    if (!b) throw new Error(`no ${base} in ${path.basename(p)}`);
    return JSON.parse(b.toString('utf8'));
  }
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function scanChat(convos, labels = {}) {
  const C = { chats: 0, messages: 0, longest: null, days: new Set() };
  for (const c of Array.isArray(convos) ? convos : []) {
    const msgs = (c.chat_messages || []).filter(m => inYear(Date.parse(m.created_at))).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    if (!msgs.length) continue;
    C.chats++;
    const topic = labels[c.uuid] || 'claude.ai chats';
    let last = 0, lastReply = 0, active = 0, startTs = 0, text = '', tp = 0, humans = 0;
    for (const m of msgs) {
      const ts = Date.parse(m.created_at);
      // Content text blocks hold only what was said; the flat text field can carry extra tool text.
      const blocks = (m.content || []).filter(b => b && b.type === 'text' && b.text).map(b => b.text).join('\n');
      const body = blocks || (typeof m.text === 'string' ? m.text : '');
      if (last && ts > last) { const add = Math.min(ts - last, GAP), k = dayKey(new Date(ts)); active += add; markWall(ts - add, ts); day(k).minutes += add / 6e4; inc(day(k).pmin, topic, add / 6e4); }
      if (ts > last) last = ts;
      if (!startTs) startTs = ts;
      C.messages++;
      if (m.sender === 'human') {
        if (!body.trim()) continue;
        if (lastReply && ts - lastReply < 30 * 60000) replyGaps.push((ts - lastReply) / 1000);
        humans++; C.days.add(dayKey(new Date(ts)));
        notePrompt(body.trim(), ts, topic, 'chat');
        if (tp < 3) { text += ' ' + body.slice(0, 1500); tp++; }
      } else {
        lastReply = ts;
        A.claudeWords += words(body);
        if (/you'?re (absolutely|completely|totally) right/i.test(body)) A.rightAgain++;
      }
    }
    if (!C.longest || msgs.length > C.longest.msgs) C.longest = { msgs: msgs.length, title: c.name || 'Untitled', topic, days: new Set(msgs.map(m => m.created_at.slice(0, 10))).size };
    A.sessions.push({ project: topic, start: startTs, end: last, min: active / 6e4, prompts: humans, genre: genreOf(text), chat: true, title: c.name || '', uuid: c.uuid });
  }
  return { chats: C.chats, messages: C.messages, days: C.days.size, longest: C.longest };
}

// scheduled Claude Code routines (claude_code_cloud in the export)
function scanRoutines(defs, runs) {
  const list = (defs?.claude_code_cloud || []);
  const r = (runs?.claude_code_cloud || []).filter(x => inYear(Date.parse(x.started_at || x.scheduled_for)));
  if (!list.length && !r.length) return null;
  const by = {};
  for (const x of r) { const k = (by[x.routine_id] ||= { runs: 0, ok: 0 }); k.runs++; if (x.status === 'succeeded') k.ok++; }
  return list.map(d => ({ name: d.name || 'Untitled routine', runs: by[d.routine_id]?.runs || 0, ok: by[d.routine_id]?.ok || 0, since: (d.created_at || '').slice(0, 10) }))
    .filter(x => x.runs).sort((a, b) => b.runs - a.runs);
}

function scanArtifacts(json) {
  const list = (json.artifacts || []).filter(a => inYear(Date.parse(a.created_at)));
  if (!list.length) return null;
  const views = list.reduce((s, a) => s + (a.view_count || 0), 0);
  const top3 = list.slice().sort((a, b) => (b.view_count || 0) - (a.view_count || 0)).slice(0, 3)
    .map(a => ({ title: a.title, views: a.view_count || 0, viewers: a.unique_viewer_count || 0, kind: a.kind || a.type }));
  const kinds = {}; for (const a of list) inc(kinds, a.kind || a.type || 'page');
  return { count: list.length, views, top: top3, kinds: top(kinds, 4) };
}

// ---------------- compute the story ----------------
function compute() {
  // models + value
  const rows = {};
  let usd = 0, tokens = 0, outTok = 0;
  for (const [id, m] of Object.entries(A.models)) {
    const pm = prettyModel(id);
    const r = (rows[pm.name] ||= { name: pm.name, family: pm.family, msgs: 0, usd: 0 });
    r.msgs += m.msgs; r.usd += m.usd; usd += m.usd;
    tokens += m.input + m.output + m.cr + m.cw; outTok += m.output;
  }
  usd += (A.serverSearches || A.webSearches) * 0.01; // web search is $10 per 1,000 on top of tokens
  const totalMsgs = Object.values(rows).reduce((a, r) => a + r.msgs, 0) || 1;
  const models = Object.values(rows).sort((a, b) => b.msgs - a.msgs).map(r => ({ ...r, share: r.msgs / totalMsgs, usd: Math.round(r.usd) }));

  // days + streak
  const active = Object.keys(A.days).filter(k => A.days[k].prompts).sort();
  let streak = 0, run = 0, prev = 0, streakEnd = null;
  for (const k of active) {
    const t = new Date(k + 'T12:00:00').getTime();
    run = prev && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1;
    if (run > streak) { streak = run; streakEnd = k; }
    prev = t;
  }
  const wallMin = wall.reduce((a, b) => a + b, 0);
  const sumMin = A.sessions.reduce((a, s) => a + s.min, 0);

  // projects / topics by active hours
  const proj = {};
  for (const s of A.sessions) { const p = (proj[s.project] ||= { name: s.project, min: 0, sessions: 0, prompts: 0, chats: 0 }); p.min += s.min; p.sessions++; p.prompts += s.prompts; if (s.chat) p.chats++; }
  const projects = Object.values(proj).filter(p => p.name !== 'Everyday life').sort((a, b) => b.min - a.min).slice(0, 6).map(p => ({ ...p, hours: +(p.min / 60).toFixed(1) }));
  const topicOrder = Object.values(proj).sort((a, b) => b.min - a.min).map(p => p.name);

  // per-day: prompts, main topic (as an index into topicOrder), mood
  const heat = {};
  for (const k of active) {
    const d = A.days[k], lead = top(d.pmin, 1)[0]?.[0] || top(d.projects, 1)[0]?.[0];
    heat[k] = [d.prompts, Math.max(0, topicOrder.indexOf(lead)), d.pos - d.neg];
  }

  // chapters: each month's main topic, from minutes actually spent that month
  const chapters = [];
  for (let mo = 0; mo < 12; mo++) {
    const pm = {};
    for (const [k, d] of Object.entries(A.days)) if (Number(k.slice(5, 7)) - 1 === mo) for (const [p, m] of Object.entries(d.pmin)) inc(pm, p, m);
    const mins = Object.values(pm).reduce((a, b) => a + b, 0);
    if (mins < 30) continue;
    const ranked = top(pm).filter(([p]) => p !== 'Everyday life' && p !== 'claude.ai chats');
    const [lead] = ranked.length ? ranked : top(pm, 1);
    chapters.push({ month: mo, lead: lead[0], leadHours: +(lead[1] / 60).toFixed(1), hours: +(mins / 60).toFixed(1), others: ranked.slice(1, 4).map(x => x[0]) });
  }

  // genres by time spent
  const g = {}; for (const s of A.sessions) if (s.genre !== 'Everything else') inc(g, s.genre, s.min);
  const gTotal = Object.values(g).reduce((a, b) => a + b, 0) || 1;
  const genres = top(g, 5).map(([name, m]) => ({ name, share: m / gTotal }));

  // biggest day
  const big = active.reduce((b, k) => (!b || A.days[k].prompts > A.days[b].prompts ? k : b), null);
  const biggest = big && { date: big, prompts: A.days[big].prompts, hours: +(A.days[big].minutes / 60).toFixed(1), project: top(A.days[big].pmin, 1)[0]?.[0] || top(A.days[big].projects, 1)[0]?.[0] || null };

  // flow: unbroken runs of activity (idle gaps under 10 minutes)
  let best = null, flows = 0;
  for (let i = 0; i < wall.length;) {
    if (!wall[i]) { i++; continue; }
    let j = i; while (j < wall.length && wall[j]) j++;
    const len = j - i;
    if (len >= 90) flows++;
    if (!best || len > best.min) best = { min: len, start: Y0 + i * 6e4, end: Y0 + j * 6e4 };
    i = j;
  }

  // comeback: the biggest gap in a topic before you came back to it for real
  let comeback = null;
  for (const t of topicOrder.filter(t => t !== 'Everyday life' && t !== 'claude.ai chats')) {
    const ds = active.filter(k => A.days[k].pmin[t] > 5);
    for (let i = 1; i < ds.length; i++) {
      const gap = Math.round((new Date(ds[i]) - new Date(ds[i - 1])) / 864e5);
      const after = ds.slice(i).reduce((s, k) => s + A.days[k].pmin[t], 0) / 60;
      if (gap >= 30 && after >= 3 && (!comeback || gap > comeback.gap)) comeback = { topic: t, gap, left: ds[i - 1], back: ds[i], hoursAfter: +after.toFixed(1) };
    }
  }

  const codeSessions = A.sessions.filter(s => !s.chat);
  const longestSession = codeSessions.reduce((b, s) => (!b || s.min > b.min ? s : b), null);
  const peakHour = A.hours.indexOf(Math.max(...A.hours));
  const NP = A.prompts || 1;
  const nightShare = (A.hours.slice(0, 5).reduce((a, b) => a + b, 0) + A.hours[23]) / NP;
  const weekendShare = (A.week[0].reduce((a, b) => a + b, 0) + A.week[6].reduce((a, b) => a + b, 0)) / NP;
  const firstCodeDay = codeSessions.length ? dayKey(new Date(Math.min(...codeSessions.map(s => s.start)))) : null;
  const medianWords = median(P.map(p => p.w));

  // how you talk (rates per prompt in your own voice)
  const V = L.voice || 1, TK = L.tokens || 1;
  const talk = {
    voicePrompts: L.voice,
    i: L.i / TK, we: L.we / TK, you: L.you / TK,
    questions: L.q / V, commands: L.cmd / V, certain: L.certain / V, hedge: L.hedge / V,
    pos: L.pos / V, neg: L.neg / V, hinglish: L.hingPrompts / V, stretch: L.stretch, exclaim: L.exclaim / V, lowercase: L.lower / V,
    hingWords: top(L.hingWords, 8), stretched: top(L.stretched, 6),
    words: top(L.vocab, 40),
    replySeconds: Math.round(median(replyGaps)), fastReplies: replyGaps.filter(s => s < 30).length / (replyGaps.length || 1),
  };

  // then vs now: your first quarter of prompts against your last quarter
  const q = Math.max(1, Math.floor(P.length / 4));
  const sortedP = P.slice().sort((a, b) => a.ts - b.ts);
  const side = arr => {
    const v = arr.filter(p => p.voice), n = v.length || 1, t = {};
    for (const p of arr) inc(t, p.topic);
    return {
      from: dayKey(new Date(arr[0]?.ts || Y0)), to: dayKey(new Date(arr[arr.length - 1]?.ts || Y0)),
      words: median(arr.map(p => p.w)), polite: v.filter(p => p.please).length / n, questions: v.filter(p => p.q).length / n,
      night: arr.filter(p => p.night).length / (arr.length || 1), commands: v.filter(p => p.cmd).length / n, hinglish: v.filter(p => p.hing).length / n,
      topic: top(t).filter(([k]) => k !== 'Everyday life')[0]?.[0] || null,
    };
  };
  const thenNow = P.length >= 40 ? { then: side(sortedP.slice(0, q)), now: side(sortedP.slice(-q)) } : null;

  // six traits, 0 to 100, each from things you can point at
  const topicMin = Object.values(proj).filter(p => p.name !== 'claude.ai chats').map(p => p.min);
  const tm = topicMin.reduce((a, b) => a + b, 0) || 1;
  const entropy = topicMin.length > 1 ? -topicMin.reduce((s, m) => s + (m / tm) * Math.log(m / tm || 1), 0) / Math.log(topicMin.length) : 0;
  const hoursPerDay = wallMin / 60 / (active.length || 1);
  const traits = [
    { key: 'curiosity', name: 'Curiosity', score: clamp(0.55 * entropy + 0.45 * talk.questions / 0.4), evidence: `${Math.round(talk.questions * 100)}% of your messages were questions, spread over ${Object.keys(proj).length} topics` },
    { key: 'drive', name: 'Drive', score: clamp(0.5 * active.length / 250 + 0.5 * streak / 45), evidence: `${active.length} active days, best streak ${streak} days` },
    { key: 'intensity', name: 'Intensity', score: clamp(0.45 * hoursPerDay / 2.5 + 0.35 * nightShare / 0.35 + 0.2 * flows / 40), evidence: `${hoursPerDay.toFixed(1)}h on an average active day, ${Math.round(nightShare * 100)}% after 11 PM` },
    { key: 'directness', name: 'Directness', score: clamp(0.55 * talk.commands / 0.45 + 0.25 * (1 - talk.hedge / 0.1) + 0.2 * (1 - medianWords / 60)), evidence: `${Math.round(talk.commands * 100)}% of messages open with a command, hedging in ${Math.round(talk.hedge * 100)}%` },
    { key: 'warmth', name: 'Warmth', score: clamp(0.6 * ((A.please + A.thanks + A.sorry) / V) / 0.15 + 0.25 * talk.pos / 0.25 + 0.15 * talk.we / 0.01), evidence: `${A.please} pleases, ${A.thanks} thank-yous, ${A.sorry} sorrys` },
    { key: 'steadiness', name: 'Steadiness', score: clamp(1 - (0.5 * talk.neg / 0.25 + 0.2 * (A.caps / V) / 0.02 + 0.3 * (A.pushback / V) / 0.03)), evidence: `frustration words in ${Math.round(talk.neg * 100)}% of messages, ${A.pushback} "still broken"s` },
  ].map(t => ({ ...t, score: Math.round(t.score * 100) }));

  // archetype from the top two traits; Claude's insights can rename it
  const [t1, t2] = traits.slice().sort((a, b) => b.score - a.score);
  const pair = [t1.key, t2.key].sort().join('+');
  const ARCH = {
    'drive+intensity': ['The Marathoner', 'You showed up every day and stayed late when it mattered.'],
    'curiosity+drive': ['The Polymath', 'A new topic every week, and you kept all of them going.'],
    'curiosity+warmth': ['The Student', 'You asked a lot, and you asked nicely.'],
    'curiosity+intensity': ['The Night Scholar', 'Big questions, late hours.'],
    'directness+intensity': ['The Operator', 'Clear orders, long shifts.'],
    'directness+drive': ['The Builder', 'You said what you wanted and you shipped it.'],
    'drive+warmth': ['The Good Teammate', 'Consistent, and polite about it.'],
    'steadiness+warmth': ['The Diplomat', 'Calm, kind, and hard to rattle.'],
    'drive+steadiness': ['The Steady Hand', 'No drama, just progress.'],
    'curiosity+directness': ['The Investigator', 'Sharp questions, straight to the point.'],
  };
  const [archName, archLine] = ARCH[pair] || [`The ${t1.name === 'Intensity' ? 'Night Shift' : t1.name === 'Drive' ? 'Marathoner' : t1.name === 'Curiosity' ? 'Explorer' : t1.name === 'Directness' ? 'Operator' : t1.name === 'Warmth' ? 'Diplomat' : 'Steady Hand'}`, 'Your year, in one word.'];
  const theme = ({ intensity: 'midnight', drive: 'midnight', curiosity: 'paper', directness: 'signal', warmth: 'clay', steadiness: 'paper' })[t1.key];

  let insights = null;
  if (INSIGHTS) { try { insights = JSON.parse(fs.readFileSync(INSIGHTS, 'utf8')); } catch (e) { log(`couldn't read insights: ${e.message}`); } }

  return {
    year: YEAR, name: NAME, generated: new Date().toISOString(), theme: insights?.theme || theme,
    coverage: { firstCodeDay, partial: !!firstCodeDay && firstCodeDay > `${YEAR}-01-31` && !A.chat, hasChat: !!A.chat, hasCode: codeSessions.length > 0 },
    totals: {
      prompts: A.prompts, promptWords: A.promptWords, claudeWords: A.claudeWords, replies: A.replies,
      sessions: codeSessions.length, activeDays: active.length, streak, streakEnd,
      hours: Math.round(wallMin / 60), claudeHours: Math.round(sumMin / 60),
      tokens, outTok, usd: Math.round(usd), linesWritten: A.linesWritten, filesTouched: filesTouched.size,
      commits: A.commits, subagents: A.subagents, webSearches: A.webSearches, avgWords: medianWords,
      longestPromptWords: A.longestPrompt?.words || 0,
      longestSessionHours: longestSession ? +(longestSession.min / 60).toFixed(1) : 0,
      nightShare, weekendShare, hoursPerDay: +hoursPerDay.toFixed(1), flows,
    },
    firstPrompt: A.firstPrompt,
    heat, topics: topicOrder.slice(0, 8), models, projects, chapters, genres, biggest,
    flow: best && { minutes: best.min, start: best.start, end: best.end },
    comeback,
    tools: top(A.tools, 8), skills: top({ ...A.skills, ...Object.fromEntries(top(A.slash).map(([k, v]) => ['/' + k, v])) }, 6),
    mcp: top(A.mcp, 5), langs: top(A.langs, 6),
    hours: A.hours, week: A.week, peakHour,
    receipts: { please: A.please, thanks: A.thanks, sorry: A.sorry, bruh: A.bruh, caps: A.caps, questions: A.questions, interrupts: A.interrupts, rightAgain: A.rightAgain, pushback: A.pushback },
    talk, thenNow, traits,
    personality: { name: archName, line: archLine, top: [t1.key, t2.key] },
    chat: A.chat, artifacts: A.artifacts, routines: A.routines,
    insights,
  };
}

// A plain-text digest for Claude to read before writing insights.json. Stays on this computer.
function writeDigest(data, file) {
  const T = data.totals, out = [];
  const pct = x => Math.round(x * 100) + '%';
  out.push(`# Recap digest for ${data.name}, ${data.year}`, '');
  out.push(`Hours ${T.hours}, active days ${T.activeDays}, streak ${T.streak}, prompts ${T.prompts}, median prompt ${T.avgWords} words, peak hour ${data.peakHour}:00, after 11 PM ${pct(T.nightShare)}, weekends ${pct(T.weekendShare)}.`);
  out.push(`Talk: questions ${pct(data.talk.questions)}, commands ${pct(data.talk.commands)}, hedging ${pct(data.talk.hedge)}, Hinglish ${pct(data.talk.hinglish)}, reply speed ${data.talk.replySeconds}s.`);
  out.push(`Traits: ${data.traits.map(t => `${t.name} ${t.score}`).join(', ')}. Computed archetype: ${data.personality.name}.`, '');
  out.push('## Months');
  for (const c of data.chapters) out.push(`- ${c.month + 1}: ${c.lead} (${c.leadHours}h of ${c.hours}h), also ${c.others.join(', ') || 'nothing else'}`);
  out.push('', `## Your words: ${data.talk.words.map(w => w[0]).join(', ')}`);
  out.push(`Hinglish: ${data.talk.hingWords.map(w => w.join(' x')).join(', ')}. Stretched: ${data.talk.stretched.map(w => w[0]).join(', ')}`, '');
  // sample of short prompts in your own voice, per month, spread evenly
  out.push('## Sample messages (your own voice, under 150 words)');
  for (let mo = 0; mo < 12; mo++) {
    const v = P.filter(p => p.voice && p.text && new Date(p.ts).getMonth() === mo).sort((a, b) => a.ts - b.ts);
    if (!v.length) continue;
    out.push('', `### ${mo + 1}`);
    const step = Math.max(1, Math.floor(v.length / 30));
    for (let i = 0; i < v.length && i / step < 30; i += step) { const d = new Date(v[i].ts); out.push(`- [${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())} ${v[i].topic}] ${v[i].text}`); }
  }
  const titles = A.sessions.filter(s => s.chat && s.title).sort((a, b) => b.min - a.min).slice(0, 40);
  out.push('', '## Biggest chats', ...titles.map(s => `- ${s.title} (${s.project}, ${(s.min / 60).toFixed(1)}h)`));
  // every chat, so Claude can tag each one with a topic (written to --labels)
  const chats = A.sessions.filter(s => s.chat).sort((a, b) => a.start - b.start);
  if (chats.length) {
    out.push('', '## All chats (uuid | first day | hours | title), for topic tagging');
    for (const s of chats) out.push(`${s.uuid} | ${dayKey(new Date(s.start))} | ${(s.min / 60).toFixed(1)} | ${s.title || '(untitled)'}`);
  }
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, out.join('\n'));
}

// ---------------- main ----------------
async function main() {
  let data;
  {
    const files = walk(ROOT);
    log(`reading ${files.length} session files from ${ROOT}`);
    let i = 0;
    for (const f of files) {
      try { await scanFile(f); } catch (e) { /* skip unreadable */ }
      if (++i % 100 === 0) log(`  ${i}/${files.length}`);
    }
    // --export points at the folder of export zips; pick out what we use
    let frames = null, cloud = null;
    if (EXPORT) {
      for (const f of fs.readdirSync(EXPORT)) {
        const p = path.join(EXPORT, f);
        if (!CHAT && /conversations.*\.(zip|json)$/i.test(f)) CHAT = p;
        if (/frames.*\.zip$/i.test(f) || f === 'artifacts.json') frames = p;
        if (/claude_code_cloud.*\.zip$/i.test(f)) cloud = p;
      }
    }
    const labels = LABELS ? JSON.parse(fs.readFileSync(LABELS, 'utf8')) : {};
    if (CHAT) {
      try { A.chat = scanChat(loadJson(CHAT, 'conversations.json'), labels); log(`claude.ai export: ${A.chat.chats} chats`); }
      catch (e) { log(`couldn't read the chat export: ${e.message}`); }
    }
    if (frames) { try { A.artifacts = scanArtifacts(loadJson(frames, 'artifacts.json')); } catch (e) { log(`couldn't read artifacts: ${e.message}`); } }
    if (cloud) { try { A.routines = scanRoutines(loadJson(cloud, 'routines.json'), loadJson(cloud, 'routine_runs.json')); } catch (e) { log(`couldn't read routines: ${e.message}`); } }
    if (!A.prompts) { log(`no prompts found for ${YEAR}. Nothing to build.`); process.exit(1); }
    data = compute();
    if (DIGEST) { writeDigest(data, DIGEST); log(`digest written to ${DIGEST}`); }
  }

  fs.mkdirSync(OUT, { recursive: true });
  let tpl = fs.readFileSync(path.join(HERE, 'template.html'), 'utf8');
  // fonts are embedded so the page works offline and never calls out to a font server
  const font = (fam, file, extra) => {
    const p = path.join(HERE, 'fonts', file);
    return fs.existsSync(p) ? `@font-face{font-family:'${fam}';src:url(data:font/woff2;base64,${fs.readFileSync(p).toString('base64')}) format('woff2');font-display:block;${extra}}` : '';
  };
  tpl = tpl.replace('/*__FONTS__*/', [
    font('Bricolage Grotesque', 'bricolage.woff2', 'font-weight:200 800;font-stretch:75% 100%;'),
    font('Instrument Serif', 'instrument-serif.woff2', 'font-style:normal;'),
    font('Instrument Serif', 'instrument-serif-italic.woff2', 'font-style:italic;'),
    font('JetBrains Mono', 'jetbrains-mono.woff2', 'font-weight:400;'),
    font('JetBrains Mono', 'jetbrains-mono-600.woff2', 'font-weight:600;'),
  ].join('\n'));
  const html = tpl.replace('/*__DATA__*/null', JSON.stringify(data).replace(/</g, '\\u003c'));
  const page = path.join(OUT, `claude-recap-${data.year}.html`);
  fs.writeFileSync(page, html);
  fs.writeFileSync(path.join(OUT, `claude-recap-${data.year}.json`), JSON.stringify(data, null, 2));
  log(`done: ${data.totals.prompts} prompts, ${data.totals.hours} hours, ${data.totals.activeDays} days`);
  console.log(page);

  if (!flag('--no-open')) {
    const [cmd, args] = process.platform === 'darwin' ? ['open', [page]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', page]] : ['xdg-open', [page]];
    try { spawn(cmd, args, { stdio: 'ignore', detached: true }).unref(); } catch { }
  }
}

main();
