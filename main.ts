// Terrace Valley — make.fun entry program (Node 22+, standard library only).
// The game is this directory's game/ folder: plain static files a desktop browser loads
// offline (game/index.html and its ES modules, no library, no network request).
// This program hands it in: it copies game/ and screenshots/ beside this file into
// /output (or $MAKEFUN_OUTPUT_DIR) and writes /output/dossier.json, the summary the
// judge reads, using the vendored make.fun library.
//
// Serve the game locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Empty /output's contents. Never touch /output itself: in the grader it is a
// root-owned mount point and this program runs as uid 65534, so removing, renaming
// or chmodding it fails with EACCES and the run exits 1.
mkdirSync(out, { recursive: true });
for (const entry of readdirSync(out)) {
  rmSync(join(out, entry), { recursive: true, force: true });
}

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The grader reads the output as another user, so set permissions explicitly
// instead of relying on umask: directories 0755, files 0644. Never chmod /output
// itself: it is root-owned and this program runs as uid 65534, so chmodding it
// fails with EPERM. Only the entries inside it are ours to chmod.
function fixPermissions(dir: string): void {
  chmodSync(dir, 0o755);
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      chmodSync(path, 0o755);
      fixPermissions(path);
    } else if (entry.isFile()) {
      chmodSync(path, 0o644);
    }
  }
}
fixPermissions(join(out, 'game'));
fixPermissions(join(out, 'screenshots'));

// The scorer's own caps (from the kit's reference/gate.json): only text_max_bytes
// shapes the bytes; the others refuse an entry the scorer would refuse (more than
// 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files in all, or a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  chmodSync(join(out, 'dossier.json'), 0o644);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every problem found by an
  // independent walk of the same rules, then exit 1. A local run is where you
  // read this before submitting — the grader keeps a run's output from you.
  console.error(diagnose(out, caps, err));
  process.exitCode = 1;
}

console.log(`Terrace Valley handed in: ${join(out, 'dossier.json')}`);

// ---- local diagnosis: the same dossier rules, checked independently ----
// Walks game/ and screenshots/ and lists every rule the entry breaks, so a
// failed local run says everything at once instead of one refusal at a time.

function walkFiles(dir: string, rel = ''): { path: string; bytes: number }[] {
  const found: { path: string; bytes: number }[] = [];
  let entries: ReturnType<typeof readdirSync>;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const e of entries) {
    const path = rel === '' ? e.name : `${rel}/${e.name}`;
    const full = join(dir, e.name);
    if (e.isDirectory()) found.push(...walkFiles(full, path));
    else if (e.isFile()) found.push({ path, bytes: lstatSync(full).size });
  }
  return found;
}

function diagnose(dir: string, caps: DossierCaps, err: Error): string {
  const lines: string[] = [];
  const gameDir = join(dir, 'game');
  const files = existsSync(gameDir) ? walkFiles(gameDir) : [];
  if (!existsSync(gameDir)) lines.push('dossier: game/ is missing (it is a directory of static files, its index.html at its root)');
  if (files.length > (caps.game_max_files ?? Infinity)) {
    lines.push(`dossier cap: game/ has ${files.length} files (max ${caps.game_max_files})`);
  }
  const total = files.reduce((sum, f) => sum + f.bytes, 0);
  if (total > (caps.game_max_bytes ?? Infinity)) {
    lines.push(`dossier cap: game/'s files come to ${total} bytes (max ${caps.game_max_bytes})`);
  }
  const index = files.find((f) => f.path === 'index.html');
  if (files.length > 0 && !index) lines.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
  else if (index && index.bytes > INDEX_HTML_MAX_BYTES) lines.push(`dossier cap: game/index.html is ${index.bytes} bytes (max ${INDEX_HTML_MAX_BYTES})`);
  for (const f of files) {
    if (Buffer.byteLength(f.path) > GAME_PATH_MAX_BYTES) lines.push(`dossier cap: game/${f.path} is a path over ${GAME_PATH_MAX_BYTES} bytes`);
  }
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  const shots = existsSync(shotsDir)
    ? readdirSync(shotsDir, { withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => e.name).sort()
    : [];
  if (shots.length === 0) lines.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  if (shots.length > maxShots) lines.push(`dossier cap: screenshots/ has ${shots.length} files (max ${maxShots})`);
  for (const name of shots) {
    const full = join(shotsDir, name);
    const bytes = lstatSync(full).size;
    if (bytes > maxShotBytes) lines.push(`dossier cap: screenshots/${name} is ${bytes} bytes (max ${maxShotBytes})`);
    const head = readFileSync(full).subarray(0, 8);
    const isPng = head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) lines.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
  }
  if (lines.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${lines.length} ${lines.length === 1 ? 'reason' : 'reasons'}):`,
    ...lines.map((l) => `  ${l}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
