#!/usr/bin/env node
// Sums Claude Code token usage for this project from the local session logs.
// Usage: node scripts/token-usage.mjs [--dir <logs folder>]
// Logs live in ~/.claude/projects/<project path with non-alphanumerics replaced by "-">/

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dirArg = process.argv.indexOf('--dir');
const logsDir =
  dirArg > -1
    ? process.argv[dirArg + 1]
    : path.join(os.homedir(), '.claude', 'projects', projectRoot.replace(/[^a-zA-Z0-9]/g, '-'));

if (!fs.existsSync(logsDir)) {
  console.error(`No logs found at ${logsDir}`);
  process.exit(1);
}

// Collect all .jsonl files, including subagent logs in subfolders.
function findLogs(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return findLogs(p);
    return e.name.endsWith('.jsonl') ? [p] : [];
  });
}

const empty = () => ({ calls: 0, input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
const add = (t, u) => {
  t.calls++;
  t.input += u.input_tokens ?? 0;
  t.cacheWrite += u.cache_creation_input_tokens ?? 0;
  t.cacheRead += u.cache_read_input_tokens ?? 0;
  t.output += u.output_tokens ?? 0;
};

const seen = new Set(); // one API response can be logged several times
const sessions = new Map(); // sessionId -> { start, totals }
const total = empty();

for (const file of findLogs(logsDir)) {
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    const usage = e.type === 'assistant' && e.message?.usage;
    if (!usage) continue;
    const key = `${e.message.id ?? ''}:${e.requestId ?? e.uuid}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const id = e.sessionId ?? path.basename(file, '.jsonl');
    if (!sessions.has(id)) sessions.set(id, { start: e.timestamp, totals: empty() });
    const s = sessions.get(id);
    if (e.timestamp && e.timestamp < s.start) s.start = e.timestamp;
    add(s.totals, usage);
    add(total, usage);
  }
}

const fmt = (n) => n.toLocaleString('en-US');
const row = (label, t) => ({
  Session: label,
  Calls: t.calls,
  Output: fmt(t.output),
  'New input': fmt(t.input + t.cacheWrite),
  'Cache reads': fmt(t.cacheRead),
  Total: fmt(t.input + t.cacheWrite + t.cacheRead + t.output),
});

const rows = [...sessions.entries()]
  .sort((a, b) => String(a[1].start).localeCompare(String(b[1].start)))
  .map(([id, s]) =>
    row(
      `${String(s.start ?? '')
        .slice(0, 16)
        .replace('T', ' ')} ${id.slice(0, 8)}`,
      s.totals,
    ),
  );
rows.push(row('ALL SESSIONS', total));

console.log(`Token usage for ${projectRoot}\nLogs: ${logsDir}\n`);
console.table(rows);
console.log(
  `\nNew work (new input + output): ${fmt(total.input + total.cacheWrite + total.output)} tokens.` +
    '\nCache reads are the conversation being re-read on each call; they are billed far cheaper.',
);
