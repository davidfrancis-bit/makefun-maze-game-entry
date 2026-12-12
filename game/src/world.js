// Level definitions and run state for The Cartographer's Descent.
// Pure logic (no DOM) so tests can drive it headlessly.
import { makeRng, generateMaze, bfsDistances, deadEnds, floorTiles, shuffle, isFloor } from './maze.js';

// Six charted vaults, then the Deep Charts scale forever. Sizes are tile
// counts (odd); `par` is the step budget the star rating is judged against.
export const LEVELS = [
  { name: 'The Sunken Index', cols: 21, rows: 15, keys: 1, gems: 5, sentries: 1, traps: 2, braid: 0.22 },
  { name: 'Hall of Marginalia', cols: 25, rows: 17, keys: 1, gems: 7, sentries: 2, traps: 4, braid: 0.18 },
  { name: 'The Drowned Meridian', cols: 29, rows: 19, keys: 1, gems: 9, sentries: 3, traps: 6, braid: 0.16 },
  { name: 'Vault of False Norths', cols: 33, rows: 21, keys: 2, gems: 11, sentries: 4, traps: 8, braid: 0.15 },
  { name: 'The Inkdark Stacks', cols: 37, rows: 23, keys: 2, gems: 13, sentries: 5, traps: 11, braid: 0.14 },
  { name: 'Heart of the Atlas', cols: 41, rows: 25, keys: 2, gems: 16, sentries: 6, traps: 14, braid: 0.13 },
];

export function levelSpec(index) {
  if (index < LEVELS.length) return LEVELS[index];
  const extra = index - LEVELS.length + 1;
  return {
    name: 'Deep Chart ' + roman(extra),
    cols: Math.min(61, 41 + extra * 4),
    rows: Math.min(39, 25 + extra * 2),
    keys: 2,
    gems: 16 + extra * 2,
    sentries: Math.min(12, 6 + extra),
    traps: 14 + extra * 3,
    braid: 0.13,
  };
}

export function roman(n) {
  const table = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, s] of table) while (n >= v) { out += s; n -= v; }
  return out || 'I';
}

/**
 * Build one vault: maze, start, exit (farthest reachable floor tile),
 * keys placed far from the start and off the direct line, gems favouring
 * dead ends, snare traps on through-routes, sentry spawn points.
 * Deterministic in (levelIndex, seed).
 */
export function buildLevel(levelIndex, seed) {
  const spec = levelSpec(levelIndex);
  const rng = makeRng((seed * 2654435761 + levelIndex * 40503 + 12345) >>> 0);
  const maze = generateMaze(spec.cols, spec.rows, rng, spec.braid);
  const start = { x: 1, y: 1 };
  const dist = bfsDistances(maze, start.x, start.y);

  // Exit: among the farthest tiles, prefer a dead end so it feels like a
  // destination worth finding rather than a corridor you pass through.
  const ends = deadEnds(maze).filter((t) => dist[t.y * maze.w + t.x] > 0);
  ends.sort((a, b) => dist[b.y * maze.w + b.x] - dist[a.y * maze.w + a.x]);
  const exitPool = ends.slice(0, Math.max(1, Math.floor(ends.length / 4)));
  const exit = exitPool[Math.floor(rng() * exitPool.length)] || { x: maze.w - 2, y: maze.h - 2 };
  const par = dist[exit.y * maze.w + exit.x];

  const taken = new Set([start.x + ',' + start.y, exit.x + ',' + exit.y]);
  const claim = (t) => taken.add(t.x + ',' + t.y);
  const free = (t) => !taken.has(t.x + ',' + t.y);

  // Keys: far from start, and far from each other, so the route bends.
  const keyCandidates = shuffle(
    floorTiles(maze).filter((t) => free(t) && dist[t.y * maze.w + t.x] >= par * 0.45),
    rng,
  );
  const keys = [];
  for (const t of keyCandidates) {
    if (keys.length >= spec.keys) break;
    if (keys.some((k) => Math.abs(k.x - t.x) + Math.abs(k.y - t.y) < 8)) continue;
    keys.push({ x: t.x, y: t.y, taken: false });
    claim(t);
  }

  // Gems: dead ends first (treasure at the end of a wrong turn), then
  // scattered floor tiles at a polite distance from the start.
  const gemSpots = shuffle(ends.filter(free), rng)
    .concat(shuffle(floorTiles(maze).filter((t) => free(t) && dist[t.y * maze.w + t.x] > 6), rng));
  const gems = [];
  for (const t of gemSpots) {
    if (gems.length >= spec.gems) break;
    if (gems.some((g) => Math.abs(g.x - t.x) + Math.abs(g.y - t.y) < 3)) continue;
    gems.push({ x: t.x, y: t.y, taken: false, hue: rng() });
    claim(t);
  }

  // Snare traps sit on through-corridors (2+ neighbours), never next to
  // the start, so they punish autopilot rather than the first step.
  const trapSpots = shuffle(
    floorTiles(maze).filter((t) => free(t) && dist[t.y * maze.w + t.x] > 8 && neighbours(maze, t) >= 2),
    rng,
  );
  const traps = [];
  for (const t of trapSpots) {
    if (traps.length >= spec.traps) break;
    if (traps.some((s) => Math.abs(s.x - t.x) + Math.abs(s.y - t.y) < 4)) continue;
    traps.push({ x: t.x, y: t.y, sprung: false });
    claim(t);
  }

  // Sentries wake up away from the start and spread across the vault.
  const sentrySpots = shuffle(
    floorTiles(maze).filter((t) => free(t) && dist[t.y * maze.w + t.x] > par * 0.4),
    rng,
  );
  const sentries = [];
  for (const t of sentrySpots) {
    if (sentries.length >= spec.sentries) break;
    if (sentries.some((s) => Math.abs(s.x - t.x) + Math.abs(s.y - t.y) < 7)) continue;
    sentries.push({
      gx: t.x, gy: t.y, px: t.x, py: t.y, tx: t.x, ty: t.y,
      home: { x: t.x, y: t.y }, wait: rng() * 0.8, phase: rng() * Math.PI * 2,
    });
    claim(t);
  }

  return {
    index: levelIndex,
    name: spec.name,
    maze,
    start,
    exit,
    par,
    keys,
    gems,
    traps,
    sentries,
    explored: new Uint8Array(maze.w * maze.h),
    exploredCount: 0,
    floorCount: floorTiles(maze).length,
  };
}

function neighbours(maze, t) {
  let n = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (isFloor(maze, t.x + dx, t.y + dy)) n++;
  }
  return n;
}

/**
 * Mark every tile within the lantern radius of (cx, cy) as explored.
 * Walls just beyond the floor edge count too, so the atlas shows the
 * corridor's shape. Returns how many tiles were newly charted.
 */
export function revealAround(level, cx, cy, radius) {
  const { maze, explored } = level;
  let fresh = 0;
  const r2 = radius * radius;
  for (let y = Math.max(0, cy - radius); y <= Math.min(maze.h - 1, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(maze.w - 1, cx + radius); x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > r2 + radius * 0.6) continue;
      const i = y * maze.w + x;
      if (!explored[i]) {
        explored[i] = 1;
        fresh++;
      }
    }
  }
  level.exploredCount += fresh;
  return fresh;
}

/** Share of the vault charted, 0..1, counting floor tiles only. */
export function chartedShare(level) {
  const { maze, explored } = level;
  let seen = 0;
  for (let i = 0; i < maze.tiles.length; i++) {
    if (maze.tiles[i] === 0 && explored[i]) seen++;
  }
  return level.floorCount === 0 ? 0 : seen / level.floorCount;
}

/** Star rating for a finished level: par steps and par time both count. */
export function starRating(steps, seconds, par) {
  const stepScore = par <= 0 ? 1 : steps / (par * 1.6);
  const timeScore = par <= 0 ? 1 : seconds / (par * 0.55);
  const worst = Math.max(stepScore, timeScore);
  if (worst <= 1) return 3;
  if (worst <= 1.6) return 2;
  return 1;
}

/** Points for the run summary: gems and charting pay, deaths cost. */
export function levelScore({ gems, charted, steps, seconds, deaths, par }) {
  const base = 1000;
  const gemBonus = gems * 150;
  const chartBonus = Math.round(charted * 500);
  const swiftBonus = Math.max(0, Math.round((par * 0.55 - seconds) * 4));
  const stepPenalty = Math.max(0, steps - par) * 2;
  const deathPenalty = deaths * 200;
  return Math.max(0, base + gemBonus + chartBonus + swiftBonus - stepPenalty - deathPenalty);
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}
