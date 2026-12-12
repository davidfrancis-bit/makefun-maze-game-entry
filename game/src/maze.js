// Seeded randomness and maze construction for The Cartographer's Descent.
// Everything here is pure logic with no DOM access, so the node test suite
// can import the exact same code the browser runs.

/** Deterministic PRNG (mulberry32). Same seed, same vault, every time. */
export function makeRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Small stable hash of a tile coordinate, used for floor/wall decoration. */
export function tileHash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 974634211) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const WALL = 1;
export const FLOOR = 0;

const DIRS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

/**
 * Carve a maze on an odd-sized tile grid with an iterative recursive
 * backtracker, then braid it: knock through a share of the remaining
 * interior walls so the vault has loops to escape through instead of
 * being a single dead-end tree. `braid` is 0..1 (share of candidate
 * walls removed). Returns { w, h, tiles } with tiles row-major.
 */
export function generateMaze(cols, rows, rng, braid = 0.16) {
  const w = cols % 2 === 0 ? cols + 1 : cols;
  const h = rows % 2 === 0 ? rows + 1 : rows;
  const tiles = new Uint8Array(w * h).fill(WALL);
  const at = (x, y) => y * w + x;
  const stack = [{ x: 1, y: 1 }];
  tiles[at(1, 1)] = FLOOR;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cur.x + d.x * 2;
      const ny = cur.y + d.y * 2;
      if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && tiles[at(nx, ny)] === WALL) {
        options.push({ d, nx, ny });
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const pick = options[Math.floor(rng() * options.length)];
    tiles[at(cur.x + pick.d.x, cur.y + pick.d.y)] = FLOOR;
    tiles[at(pick.nx, pick.ny)] = FLOOR;
    stack.push({ x: pick.nx, y: pick.ny });
  }
  // Braiding: remove interior walls that separate two floor tiles.
  const candidates = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (tiles[at(x, y)] !== WALL) continue;
      const horiz = tiles[at(x - 1, y)] === FLOOR && tiles[at(x + 1, y)] === FLOOR;
      const vert = tiles[at(x, y - 1)] === FLOOR && tiles[at(x, y + 1)] === FLOOR;
      if (horiz !== vert) candidates.push(at(x, y));
    }
  }
  shuffle(candidates, rng);
  const remove = Math.floor(candidates.length * braid);
  for (let i = 0; i < remove; i++) tiles[candidates[i]] = FLOOR;
  return { w, h, tiles };
}

export function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function isFloor(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.w && y < maze.h && maze.tiles[y * maze.w + x] === FLOOR;
}

/**
 * Breadth-first distances from (sx, sy) over floor tiles.
 * `blocked` is an optional Set of "x,y" keys treated as walls
 * (used for the locked exit gate). Unreached tiles stay -1.
 */
export function bfsDistances(maze, sx, sy, blocked = null) {
  const dist = new Int32Array(maze.w * maze.h).fill(-1);
  const queue = [sy * maze.w + sx];
  dist[sy * maze.w + sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % maze.w;
    const cy = Math.floor(cur / maze.w);
    for (const d of DIRS) {
      const nx = cx + d.x;
      const ny = cy + d.y;
      if (!isFloor(maze, nx, ny)) continue;
      if (blocked && blocked.has(nx + ',' + ny)) continue;
      const ni = ny * maze.w + nx;
      if (dist[ni] !== -1) continue;
      dist[ni] = dist[cur] + 1;
      queue.push(ni);
    }
  }
  return dist;
}

/** Shortest path (list of {x,y}, excluding the start) or null if none. */
export function bfsPath(maze, sx, sy, tx, ty, blocked = null) {
  if (sx === tx && sy === ty) return [];
  const prev = new Int32Array(maze.w * maze.h).fill(-2);
  const queue = [sy * maze.w + sx];
  prev[sy * maze.w + sx] = -1;
  const goal = ty * maze.w + tx;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur === goal) break;
    const cx = cur % maze.w;
    const cy = Math.floor(cur / maze.w);
    for (const d of DIRS) {
      const nx = cx + d.x;
      const ny = cy + d.y;
      if (!isFloor(maze, nx, ny)) continue;
      if (blocked && blocked.has(nx + ',' + ny) && !(nx === tx && ny === ty)) continue;
      const ni = ny * maze.w + nx;
      if (prev[ni] !== -2) continue;
      prev[ni] = cur;
      queue.push(ni);
    }
  }
  if (prev[goal] === -2) return null;
  const path = [];
  for (let cur = goal; cur !== -1; cur = prev[cur]) {
    path.push({ x: cur % maze.w, y: Math.floor(cur / maze.w) });
  }
  path.reverse();
  path.shift();
  return path;
}

/** All floor tiles, as {x, y} objects. */
export function floorTiles(maze) {
  const out = [];
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      if (maze.tiles[y * maze.w + x] === FLOOR) out.push({ x, y });
    }
  }
  return out;
}

/** Dead ends (floor tiles with exactly one floor neighbour). */
export function deadEnds(maze) {
  return floorTiles(maze).filter((t) => {
    let n = 0;
    for (const d of DIRS) if (isFloor(maze, t.x + d.x, t.y + d.y)) n++;
    return n === 1;
  });
}
