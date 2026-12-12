// The Cartographer's Descent — game state, input and the main loop.
// Rendering lives in render.js, vault construction in world.js/maze.js,
// synthesized sound in audio.js. No assets, no network, no libraries.
import { bfsPath, isFloor } from './maze.js';
import { buildLevel, revealAround, chartedShare, starRating, levelScore, LEVELS } from './world.js';
import { drawScene, STAGE_W, STAGE_H, VIEW, TILE } from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const sound = new SoundBank();

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const baseSeed = Number(params.get('seed') || 20261212) >>> 0;

const state = {
  mode: 'title',
  level: null,
  player: null,
  cam: null,
  stats: freshStats(),
  particles: [],
  floats: [],
  trail: [],
  stamina: 1,
  shake: 0,
  muted: false,
  lastResult: null,
  seed: baseSeed,
};

function freshStats() {
  return {
    levelTime: 0, totalTime: 0, steps: 0, totalSteps: 0,
    gemsGot: 0, totalGems: 0, keysHeld: 0, deaths: 0, score: 0,
  };
}

function newPlayer(level) {
  return {
    gx: level.start.x, gy: level.start.y,
    px: level.start.x, py: level.start.y,
    dir: { x: 1, y: 0 }, moving: false,
    invuln: 0, stun: 0, path: [],
  };
}

function loadLevel(index, keepRun) {
  state.level = buildLevel(index, state.seed);
  state.player = newPlayer(state.level);
  state.trail = [{ x: state.level.start.x, y: state.level.start.y }];
  state.particles = [];
  state.floats = [];
  state.stamina = 1;
  if (!keepRun) state.stats = freshStats();
  state.stats.levelTime = 0;
  state.stats.steps = 0;
  state.stats.gemsGot = 0;
  state.stats.keysHeld = 0;
  revealAround(state.level, state.player.gx, state.player.gy, 4);
  announce('Level ' + (index + 1) + ': ' + state.level.name
    + '. Find ' + state.level.keys.length + ' brass key(s), then reach the exit portal.');
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

// ---------- movement ----------

const held = [];
const KEY_DIRS = {
  ArrowUp: { x: 0, y: -1 }, KeyW: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 }, KeyS: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 }, KeyA: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 }, KeyD: { x: 1, y: 0 },
};
let sprintHeld = false;
let bumpCooldown = 0;

function passable(x, y) {
  if (!isFloor(state.level.maze, x, y)) return false;
  const { exit, keys } = state.level;
  if (x === exit.x && y === exit.y && state.stats.keysHeld < keys.length) return false;
  return true;
}

function tryStep(dir) {
  const p = state.player;
  p.dir = dir;
  const nx = p.gx + dir.x;
  const ny = p.gy + dir.y;
  if (!passable(nx, ny)) {
    const { exit, keys } = state.level;
    if (nx === exit.x && ny === exit.y && state.stats.keysHeld < keys.length && bumpCooldown <= 0) {
      addFloat(exit.x, exit.y, 'Sealed — need ' + (keys.length - state.stats.keysHeld) + ' key(s)', '#ff8fc4');
      sound.bump();
      bumpCooldown = 0.9;
    } else if (bumpCooldown <= 0) {
      sound.bump();
      bumpCooldown = 0.25;
    }
    return false;
  }
  p.gx = nx;
  p.gy = ny;
  return true;
}

function onEnterTile(x, y) {
  const { level, stats } = state;
  stats.steps++;
  stats.totalSteps++;
  revealAround(level, x, y, 4);
  const last = state.trail[state.trail.length - 1];
  if (!last || last.x !== x || last.y !== y) {
    state.trail.push({ x, y });
    if (state.trail.length > 140) state.trail.shift();
  }
  for (const gem of level.gems) {
    if (!gem.taken && gem.x === x && gem.y === y) {
      gem.taken = true;
      stats.gemsGot++;
      stats.totalGems++;
      burst(x, y, '#37e0d8', 14);
      addFloat(x, y, '+150 gem', '#7df0c8');
      sound.gem();
    }
  }
  for (const key of level.keys) {
    if (!key.taken && key.x === x && key.y === y) {
      key.taken = true;
      stats.keysHeld++;
      burst(x, y, '#ffd76a', 20);
      if (stats.keysHeld >= level.keys.length) {
        addFloat(x, y, 'EXIT UNSEALED!', '#ff8fc4');
        burst(level.exit.x, level.exit.y, '#ff3fa4', 30);
        sound.unlock();
        announce('All keys found. The exit portal is open.');
      } else {
        addFloat(x, y, 'Brass key ' + stats.keysHeld + '/' + level.keys.length, '#ffd76a');
        sound.key();
      }
    }
  }
  for (const trap of level.traps) {
    if (!trap.sprung && trap.x === x && trap.y === y) {
      trap.sprung = true;
      state.player.stun = 0.9;
      state.player.path = [];
      state.shake = Math.max(state.shake, 0.45);
      burst(x, y, '#e64637', 12);
      addFloat(x, y, 'Snared!', '#ff9a8a');
      sound.snare();
    }
  }
  if (x === level.exit.x && y === level.exit.y && stats.keysHeld >= level.keys.length) {
    completeLevel();
  }
}

function updatePlayer(dt) {
  const p = state.player;
  p.invuln = Math.max(0, p.invuln - dt);
  p.stun = Math.max(0, p.stun - dt);
  bumpCooldown = Math.max(0, bumpCooldown - dt);

  const sprinting = sprintHeld && state.stamina > 0.02 && p.stun <= 0;
  if (sprinting && p.moving) state.stamina = Math.max(0, state.stamina - dt * 0.34);
  else state.stamina = Math.min(1, state.stamina + dt * 0.22);

  // Start the next tile step when settled on a tile centre.
  if (p.px === p.gx && p.py === p.gy && p.stun <= 0) {
    let stepped = false;
    if (held.length > 0) {
      p.path = [];
      stepped = tryStep(held[held.length - 1]);
    } else if (p.path.length > 0) {
      const next = p.path[0];
      const dir = { x: Math.sign(next.x - p.gx), y: Math.sign(next.y - p.gy) };
      if (tryStep(dir)) {
        p.path.shift();
        stepped = true;
      } else p.path = [];
    }
    p.moving = stepped;
    if (stepped) sound.step(sprinting);
  }

  // Glide toward the target tile (animated tween, never a teleport).
  const speed = (sprinting ? 9.6 : 6.4) * dt;
  const dx = p.gx - p.px;
  const dy = p.gy - p.py;
  const dist = Math.hypot(dx, dy);
  if (dist > 0) {
    if (dist <= speed) {
      p.px = p.gx;
      p.py = p.gy;
      p.moving = false;
      onEnterTile(p.gx, p.gy);
    } else {
      p.px += (dx / dist) * speed;
      p.py += (dy / dist) * speed;
      p.moving = true;
    }
  }
  revealAround(state.level, Math.round(p.px), Math.round(p.py), 4);
}

// ---------- sentries ----------

function updateSentries(dt) {
  const { level, player } = state;
  const speed = (2.1 + Math.min(1.6, level.index * 0.22)) * dt;
  for (const s of level.sentries) {
    if (s.px === s.tx && s.py === s.ty) {
      s.wait -= dt;
      if (s.wait > 0) continue;
      const next = sentryNextTile(s);
      if (next) {
        s.tx = next.x;
        s.ty = next.y;
        s.gx = next.x;
        s.gy = next.y;
      }
      s.wait = 0.12;
    }
    const dx = s.tx - s.px;
    const dy = s.ty - s.py;
    const dist = Math.hypot(dx, dy);
    if (dist > 0) {
      const step = Math.min(dist, speed);
      s.px += (dx / dist) * step;
      s.py += (dy / dist) * step;
    }
    // Caught: back to START, keys and gems kept, brief mercy invulnerability.
    if (player.invuln <= 0 && Math.hypot(s.px - player.px, s.py - player.py) < 0.55) {
      state.stats.deaths++;
      state.shake = 1;
      burst(player.px, player.py, '#8b5cf6', 26);
      addFloat(level.start.x, level.start.y, 'Caught! Back to START', '#c4b5fd');
      player.gx = level.start.x;
      player.gy = level.start.y;
      player.px = level.start.x;
      player.py = level.start.y;
      player.path = [];
      player.invuln = 2.5;
      sound.caught();
      announce('An ink wisp caught you. Back to the start of the level.');
    }
  }
}

function sentryNextTile(s) {
  const { level, player } = state;
  const distToPlayer = Math.abs(s.tx - player.gx) + Math.abs(s.ty - player.gy);
  if (distToPlayer <= 7 && distToPlayer > 0) {
    const path = bfsPath(level.maze, s.tx, s.ty, player.gx, player.gy);
    if (path && path.length > 0 && !(path[0].x === level.exit.x && path[0].y === level.exit.y)) {
      return path[0];
    }
  }
  const options = [];
  for (const d of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
    const nx = s.tx + d.x;
    const ny = s.ty + d.y;
    if (isFloor(level.maze, nx, ny) && !(nx === level.exit.x && ny === level.exit.y)) {
      options.push({ x: nx, y: ny });
    }
  }
  if (options.length === 0) return null;
  return options[Math.floor(Math.random() * options.length)];
}

// ---------- level flow ----------

function completeLevel() {
  const { level, stats } = state;
  const charted = chartedShare(level);
  const score = levelScore({
    gems: stats.gemsGot, charted, steps: stats.steps,
    seconds: stats.levelTime, deaths: stats.deaths, par: level.par,
  });
  stats.score += score;
  state.lastResult = {
    level: level.index, name: level.name, seconds: stats.levelTime,
    steps: stats.steps, par: level.par, gems: stats.gemsGot,
    gemsTotal: level.gems.length, charted, deaths: stats.deaths,
    stars: starRating(stats.steps, stats.levelTime, level.par),
    score, final: level.index === LEVELS.length - 1,
  };
  burst(level.exit.x, level.exit.y, '#ff3fa4', 42);
  burst(level.exit.x, level.exit.y, '#37e0d8', 30);
  sound.fanfare();
  state.mode = 'levelComplete';
  announce('Vault charted in ' + Math.floor(stats.levelTime) + ' seconds and ' + stats.steps + ' steps.');
}

function advance() {
  const next = state.level.index + 1;
  if (state.mode === 'victory') {
    loadLevel(LEVELS.length, true); // endless Deep Charts
    state.mode = 'playing';
    return;
  }
  if (next === LEVELS.length) {
    state.mode = 'victory';
    sound.fanfare();
    return;
  }
  loadLevel(next, true);
  state.mode = 'playing';
}

function restartRun() {
  state.seed = (baseSeed + Math.floor(Math.random() * 100000)) >>> 0;
  loadLevel(0, false);
  state.mode = 'playing';
}

// ---------- effects ----------

function burst(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 0.6 + Math.random() * 2.4;
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.7,
      life: 0.55 + Math.random() * 0.7, size: 2 + Math.random() * 3.4, color,
    });
  }
}

function addFloat(x, y, text, color) {
  state.floats.push({ x, y, text, color, life: 1.4 });
}

function updateEffects(dt) {
  state.shake = Math.max(0, state.shake - dt * 2.6);
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 2.2 * dt;
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floats) f.life -= dt;
  state.floats = state.floats.filter((f) => f.life > 0);
}

// ---------- input ----------

window.addEventListener('keydown', (event) => {
  sound.wake();
  const dir = KEY_DIRS[event.code];
  if (dir) {
    event.preventDefault();
    if (state.mode === 'playing' && !held.includes(dir)) held.push(dir);
    return;
  }
  if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') sprintHeld = true;
  if (event.code === 'Space') event.preventDefault();
  if (event.repeat) return;
  if (event.code === 'Enter' || event.code === 'Space') confirm();
  else if (event.code === 'KeyP' || event.code === 'Escape') togglePause();
  else if (event.code === 'KeyR') {
    if (state.mode === 'victory') restartRun();
    else if (state.mode === 'playing' || state.mode === 'paused') {
      const idx = state.level.index;
      loadLevel(idx, true);
      state.mode = 'playing';
    }
  } else if (event.code === 'KeyM') {
    state.muted = sound.toggleMute();
  }
});

window.addEventListener('keyup', (event) => {
  const dir = KEY_DIRS[event.code];
  if (dir) {
    const i = held.indexOf(dir);
    if (i >= 0) held.splice(i, 1);
  }
  if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') sprintHeld = false;
});

function confirm() {
  sound.wake();
  if (state.mode === 'title') {
    loadLevel(0, false);
    state.mode = 'playing';
    sound.click();
  } else if (state.mode === 'levelComplete' || state.mode === 'victory') {
    advance();
    sound.click();
  } else if (state.mode === 'paused') {
    state.mode = 'playing';
  }
}

function togglePause() {
  if (state.mode === 'playing') state.mode = 'paused';
  else if (state.mode === 'paused') state.mode = 'playing';
}

function stagePoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * STAGE_W,
    y: ((event.clientY - rect.top) / rect.height) * STAGE_H,
  };
}

canvas.addEventListener('pointerdown', (event) => {
  sound.wake();
  if (state.mode !== 'playing') {
    confirm();
    return;
  }
  const pt = stagePoint(event);
  if (!state.cam) return;
  if (pt.x < VIEW.x || pt.x > VIEW.x + VIEW.w || pt.y < VIEW.y || pt.y > VIEW.y + VIEW.h) return;
  const tx = Math.floor(state.cam.x + (pt.x - VIEW.x) / TILE);
  const ty = Math.floor(state.cam.y + (pt.y - VIEW.y) / TILE);
  if (!isFloor(state.level.maze, tx, ty)) return;
  const blocked = new Set();
  if (state.stats.keysHeld < state.level.keys.length) {
    blocked.add(state.level.exit.x + ',' + state.level.exit.y);
  }
  const path = bfsPath(state.level.maze, state.player.gx, state.player.gy, tx, ty, blocked);
  if (path && path.length > 0) {
    state.player.path = path;
    burst(tx, ty, '#ffb84d', 6);
  }
});

// Touch swipe: a flick sets a held direction briefly.
let touchStart = null;
canvas.addEventListener('touchstart', (event) => {
  const t = event.changedTouches[0];
  touchStart = { x: t.clientX, y: t.clientY };
}, { passive: true });
canvas.addEventListener('touchend', (event) => {
  if (!touchStart || state.mode !== 'playing') return;
  const t = event.changedTouches[0];
  const dx = t.clientX - touchStart.x;
  const dy = t.clientY - touchStart.y;
  touchStart = null;
  if (Math.hypot(dx, dy) < 24) return;
  const dir = Math.abs(dx) > Math.abs(dy)
    ? { x: Math.sign(dx), y: 0 }
    : { x: 0, y: Math.sign(dy) };
  held.length = 0;
  held.push(dir);
  setTimeout(() => {
    const i = held.indexOf(dir);
    if (i >= 0) held.splice(i, 1);
  }, 420);
}, { passive: true });

// ---------- deterministic screenshot staging ----------
// ?shot=play|map|win|title&seed=N builds a rich, honest mid-run state by
// actually walking BFS routes through the generated vault and revealing
// the atlas along the way. Normal play never takes this path.

function walkRoute(points, revealRadius = 4) {
  const level = state.level;
  const trail = [];
  let at = { ...level.start };
  for (const target of points) {
    const path = bfsPath(level.maze, at.x, at.y, target.x, target.y) || [];
    for (const step of path) {
      trail.push(step);
      revealAround(level, step.x, step.y, revealRadius);
    }
    at = target;
  }
  revealAround(level, level.start.x, level.start.y, revealRadius);
  return trail;
}

function stageShot(kind) {
  if (kind === 'title') {
    loadLevel(0, false);
    // Backdrop only: chart the first stretch toward the key, no further.
    const route = bfsPath(state.level.maze, 1, 1, state.level.keys[0].x, state.level.keys[0].y) || [];
    for (const step of route.slice(0, Math.floor(route.length * 0.45))) {
      revealAround(state.level, step.x, step.y, 3);
    }
    state.mode = 'title';
    return;
  }
  if (kind === 'map') {
    loadLevel(3, false);
    const level = state.level;
    const route = walkRoute([level.keys[0], level.gems[2], level.gems[5]], 3);
    const spot = route[Math.floor(route.length * 0.72)] || level.start;
    placePlayer(spot, route);
    level.keys[0].taken = true;
    markGemsNear(route, 6);
    Object.assign(state.stats, {
      levelTime: 164, totalTime: 612, steps: 287, totalSteps: 903,
      keysHeld: 1, deaths: 1, score: 5240,
    });
    state.stats.gemsGot = level.gems.filter((g) => g.taken).length;
    state.mode = 'playing';
    return;
  }
  // play (cover) and win share a Level 3 run that is nearly home:
  // key in hand, portal unsealed and in view, atlas about half charted.
  loadLevel(2, false);
  const level = state.level;
  const route = walkRoute([level.keys[0], level.exit], 3);
  const nearExit = route[Math.max(0, route.length - 6)] || level.start;
  placePlayer(nearExit, route.slice(0, route.length - 5));
  level.keys[0].taken = true;
  markGemsNear(route, 7);
  Object.assign(state.stats, {
    levelTime: 107, totalTime: 342, steps: 213, totalSteps: 521,
    keysHeld: 1, deaths: 1, score: 3860,
  });
  state.stats.gemsGot = level.gems.filter((g) => g.taken).length;
  // Park a wisp in view for menace, a few tiles behind the player.
  if (level.sentries[0] && route.length > 14) {
    const s = level.sentries[0];
    const spot = route[route.length - 13];
    s.px = s.tx = s.gx = spot.x;
    s.py = s.ty = s.gy = spot.y;
    revealAround(level, spot.x, spot.y, 3);
  }
  if (kind === 'win') {
    state.stats.levelTime = 128;
    state.stats.steps = 196;
    state.lastResult = {
      level: 2, name: level.name, seconds: 128, steps: 196, par: level.par,
      gems: state.stats.gemsGot, gemsTotal: level.gems.length,
      charted: chartedShare(level), deaths: 1, stars: 2, score: 2410, final: false,
    };
    state.mode = 'levelComplete';
  } else {
    state.mode = 'playing';
  }
}

function placePlayer(spot, route) {
  const p = state.player;
  p.gx = p.px = spot.x;
  p.gy = p.py = spot.y;
  const prev = route[route.length - 2] || spot;
  p.dir = { x: Math.sign(spot.x - prev.x) || 1, y: Math.sign(spot.y - prev.y) };
  if (p.dir.x !== 0) p.dir.y = 0;
  state.trail = route.slice(-120);
  revealAround(state.level, spot.x, spot.y, 4);
}

function markGemsNear(route, count) {
  const level = state.level;
  const scored = level.gems.map((gem) => {
    let best = Infinity;
    for (const step of route) {
      best = Math.min(best, Math.abs(step.x - gem.x) + Math.abs(step.y - gem.y));
    }
    return { gem, best };
  }).sort((a, b) => a.best - b.best);
  scored.slice(0, count).forEach(({ gem }) => { gem.taken = true; });
}

// ---------- boot and loop ----------

function fitCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = STAGE_W * dpr;
  canvas.height = STAGE_H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

if (shotMode) stageShot(shotMode);
else {
  loadLevel(0, false);
  walkRoute([state.level.keys[0]]);
  state.mode = 'title';
}

let lastMs = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - lastMs) / 1000);
  lastMs = nowMs;
  if (state.mode === 'playing' && !shotMode) {
    state.stats.levelTime += dt;
    state.stats.totalTime += dt;
    updatePlayer(dt);
    updateSentries(dt);
  }
  updateEffects(dt);
  drawScene(ctx, state, nowMs / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Small handle for automated checks; harmless in normal play.
window.__descent = state;
