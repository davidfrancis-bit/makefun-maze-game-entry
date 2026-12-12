// Canvas rendering for The Cartographer's Descent.
// One 1280x800 logical stage: a lantern-lit maze viewport on the left,
// the filling-in atlas (minimap) and run ledger on the right, and a
// counted, timed HUD across the top. All art is drawn in code.
import { tileHash } from './maze.js';
import { chartedShare, formatClock } from './world.js';

export const STAGE_W = 1280;
export const STAGE_H = 800;
export const VIEW = { x: 16, y: 78, w: 916, h: 706 };
export const SIDE = { x: 948, y: 78, w: 316, h: 706 };
export const TILE = 46;

const INK = '#0a141f';
const PANEL = '#10202f';
const PANEL_EDGE = '#2a4a5e';
const PARCH = '#ecd9ab';
const PARCH_DARK = '#dcc491';
const WALL_TOP = '#1e5f66';
const WALL_FACE = '#123c46';
const WALL_EDGE = '#0b2831';
const AMBER = '#ffb84d';
const PORTAL = '#ff3fa4';
const CYAN = '#37e0d8';
const TEXT = '#f3e9d2';
const MUTED = '#9db8c4';

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Segoe UI", system-ui, -apple-system, sans-serif';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = PANEL) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  rr(ctx, x, y, w, h, 14);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, 14);
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function label(ctx, text, x, y, size, color, align = 'left', font = SANS, weight = 600) {
  ctx.fillStyle = color;
  ctx.font = weight + ' ' + size + 'px ' + font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

/** Camera in tile units, centred on the player and clamped to the vault. */
export function cameraFor(state) {
  const { level, player } = state;
  const vw = VIEW.w / TILE;
  const vh = VIEW.h / TILE;
  const clamp = (v, max) => Math.max(0, Math.min(Math.max(0, max), v));
  return {
    x: clamp(player.px + 0.5 - vw / 2, level.maze.w - vw),
    y: clamp(player.py + 0.5 - vh / 2, level.maze.h - vh),
    vw, vh,
  };
}

export function drawScene(ctx, state, now) {
  const grad = ctx.createLinearGradient(0, 0, 0, STAGE_H);
  grad.addColorStop(0, '#0d1c2b');
  grad.addColorStop(1, '#08111b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  drawTopBar(ctx, state);
  drawMazeView(ctx, state, now);
  drawSidebar(ctx, state, now);
  if (state.mode === 'title') drawTitle(ctx, state, now);
  if (state.mode === 'paused') drawPause(ctx, state);
  if (state.mode === 'levelComplete') drawLevelComplete(ctx, state, now);
  if (state.mode === 'victory') drawVictory(ctx, state, now);
}

function hudChip(ctx, x, caption, value, color) {
  label(ctx, caption, x, 22, 11, MUTED, 'left', SANS, 700);
  label(ctx, value, x, 46, 25, color, 'left', SANS, 800);
}

function drawTopBar(ctx, state) {
  const s = state.stats;
  panel(ctx, 16, 10, STAGE_W - 32, 58, '#0e1e2e');
  label(ctx, "THE CARTOGRAPHER'S DESCENT", 34, 39, 19, TEXT, 'left', SERIF, 700);
  label(ctx, 'Level ' + (state.level.index + 1) + ' · ' + state.level.name, 372, 39, 16, CYAN, 'left', SANS, 600);
  hudChip(ctx, 742, 'TIME', formatClock(s.levelTime), AMBER);
  hudChip(ctx, 850, 'STEPS', String(s.steps), TEXT);
  hudChip(ctx, 958, 'GEMS', s.gemsGot + ' / ' + state.level.gems.length, '#7df0c8');
  hudChip(ctx, 1066, 'KEYS', s.keysHeld + ' / ' + state.level.keys.length, '#ffd76a');
  hudChip(ctx, 1168, 'CHARTED', Math.round(chartedShare(state.level) * 100) + '%', '#c9a7ff');
}

function tileScreen(cam, tx, ty) {
  return { x: VIEW.x + (tx - cam.x) * TILE, y: VIEW.y + (ty - cam.y) * TILE };
}

function drawMazeView(ctx, state, now) {
  const { level, player } = state;
  const cam = cameraFor(state);
  state.cam = cam;
  ctx.save();
  rr(ctx, VIEW.x, VIEW.y, VIEW.w, VIEW.h, 14);
  ctx.clip();
  ctx.fillStyle = '#071019';
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
  if (state.shake > 0) {
    const m = state.shake * 7;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }

  const x0 = Math.max(0, Math.floor(cam.x) - 1);
  const y0 = Math.max(0, Math.floor(cam.y) - 1);
  const x1 = Math.min(level.maze.w - 1, Math.ceil(cam.x + cam.vw) + 1);
  const y1 = Math.min(level.maze.h - 1, Math.ceil(cam.y + cam.vh) + 1);

  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const { x, y } = tileScreen(cam, tx, ty);
      if (level.maze.tiles[ty * level.maze.w + tx] === 1) drawWall(ctx, tx, ty, x, y, level);
      else drawFloor(ctx, tx, ty, x, y);
    }
  }

  drawTrail(ctx, state, cam);
  for (const trap of level.traps) drawTrap(ctx, state, cam, trap, now);
  for (const gem of level.gems) if (!gem.taken) drawGem(ctx, state, cam, gem, now);
  for (const key of level.keys) if (!key.taken) drawKey(ctx, state, cam, key, now);
  drawExit(ctx, state, cam, now);
  drawStartMark(ctx, state, cam);
  for (const sentry of level.sentries) drawSentry(ctx, state, cam, sentry, now);
  drawPlayer(ctx, state, cam, now);
  drawParticles(ctx, state, cam);
  drawFog(ctx, state, cam, x0, y0, x1, y1);
  drawLanternGlow(ctx, state, cam, now);
  drawFloats(ctx, state, cam);
  ctx.restore();

  rr(ctx, VIEW.x, VIEW.y, VIEW.w, VIEW.h, 14);
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  drawExitBeacon(ctx, state, cam, now);
}

function drawFloor(ctx, tx, ty, x, y) {
  const checker = (tx + ty) % 2 === 0;
  ctx.fillStyle = checker ? PARCH : PARCH_DARK;
  ctx.fillRect(x, y, TILE, TILE);
  // Stone seams and speckle, stable per tile.
  ctx.strokeStyle = 'rgba(120,90,40,0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
  ctx.fillStyle = 'rgba(110,82,38,0.35)';
  for (let i = 0; i < 3; i++) {
    const hx = tileHash(tx, ty, i * 3 + 1);
    const hy = tileHash(tx, ty, i * 3 + 2);
    ctx.fillRect(x + 5 + hx * (TILE - 10), y + 5 + hy * (TILE - 10), 2.4, 2.4);
  }
  if (tileHash(tx, ty, 9) > 0.86) {
    ctx.strokeStyle = 'rgba(110,82,38,0.4)';
    ctx.beginPath();
    ctx.moveTo(x + 8, y + TILE - 10);
    ctx.lineTo(x + TILE * 0.45, y + TILE * 0.55);
    ctx.lineTo(x + TILE - 9, y + TILE * 0.62);
    ctx.stroke();
  }
}

function drawWall(ctx, tx, ty, x, y, level) {
  const below = ty + 1 < level.maze.h && level.maze.tiles[(ty + 1) * level.maze.w + tx] === 0;
  ctx.fillStyle = WALL_FACE;
  ctx.fillRect(x, y, TILE, TILE);
  // Raised top face with a bevel, so corridors read as carved channels.
  const inset = 3;
  const lift = below ? 7 : 3;
  const topGrad = ctx.createLinearGradient(x, y, x, y + TILE);
  topGrad.addColorStop(0, '#27707a');
  topGrad.addColorStop(1, WALL_TOP);
  ctx.fillStyle = topGrad;
  rr(ctx, x + inset, y + inset, TILE - inset * 2, TILE - inset - lift, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,230,220,0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  if (below) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x + inset, y + TILE - lift, TILE - inset * 2, 3);
  }
  // Moss and vines on some blocks.
  const h = tileHash(tx, ty, 21);
  if (h > 0.72) {
    ctx.fillStyle = 'rgba(74,160,110,0.55)';
    for (let i = 0; i < 4; i++) {
      const vx = x + 7 + tileHash(tx, ty, 30 + i) * (TILE - 14);
      const vy = y + 7 + tileHash(tx, ty, 40 + i) * (TILE - 18);
      ctx.beginPath();
      ctx.arc(vx, vy, 2.6 + tileHash(tx, ty, 50 + i) * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (h < 0.14) {
    ctx.strokeStyle = 'rgba(6,24,30,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 10, y + 8);
    ctx.lineTo(x + TILE * 0.5, y + TILE * 0.45);
    ctx.lineTo(x + TILE - 12, y + TILE * 0.4);
    ctx.stroke();
  }
}

function seen(state, tx, ty) {
  return state.level.explored[ty * state.level.maze.w + tx] === 1;
}

function drawFog(ctx, state, cam, x0, y0, x1, y1) {
  const { level, player } = state;
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const d = Math.hypot(tx - player.px, ty - player.py);
      let alpha = 0;
      if (!seen(state, tx, ty)) alpha = 0.9;
      else if (d > 4.6) alpha = Math.min(0.58, 0.18 + (d - 4.6) * 0.09);
      else if (d > 3.4) alpha = (d - 3.4) * 0.14;
      if (alpha <= 0.01) continue;
      const { x, y } = tileScreen(cam, tx, ty);
      ctx.fillStyle = 'rgba(5,12,20,' + alpha.toFixed(3) + ')';
      ctx.fillRect(x, y, TILE, TILE);
    }
  }
  void level;
}

function drawLanternGlow(ctx, state, cam, now) {
  const p = tileScreen(cam, state.player.px, state.player.py);
  const cx = p.x + TILE / 2;
  const cy = p.y + TILE / 2;
  const flicker = 1 + Math.sin(now * 9) * 0.02 + Math.sin(now * 23) * 0.015;
  const warm = ctx.createRadialGradient(cx, cy, 10, cx, cy, TILE * 4.4 * flicker);
  warm.addColorStop(0, 'rgba(255,190,90,0.34)');
  warm.addColorStop(0.55, 'rgba(255,160,60,0.13)');
  warm.addColorStop(1, 'rgba(255,150,50,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
  const vig = ctx.createRadialGradient(
    VIEW.x + VIEW.w / 2, VIEW.y + VIEW.h / 2, VIEW.h * 0.42,
    VIEW.x + VIEW.w / 2, VIEW.y + VIEW.h / 2, VIEW.h * 0.85,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(2,6,12,0.5)');
  ctx.fillStyle = vig;
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
}

function drawTrail(ctx, state, cam) {
  ctx.fillStyle = 'rgba(146,90,32,0.5)';
  for (const t of state.trail) {
    const { x, y } = tileScreen(cam, t.x, t.y);
    ctx.beginPath();
    ctx.arc(x + TILE / 2, y + TILE / 2, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTrap(ctx, state, cam, trap, now) {
  if (!seen(state, trap.x, trap.y)) return;
  const { x, y } = tileScreen(cam, trap.x, trap.y);
  const cx = x + TILE / 2;
  const cy = y + TILE / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = trap.sprung ? 'rgba(150,60,40,0.5)' : 'rgba(190,52,44,0.9)';
  ctx.lineWidth = 2.4;
  ctx.strokeRect(-11, -11, 22, 22);
  ctx.restore();
  if (!trap.sprung) {
    const pulse = 0.6 + Math.sin(now * 4 + trap.x) * 0.4;
    ctx.fillStyle = 'rgba(230,70,55,' + (0.55 * pulse).toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGem(ctx, state, cam, gem, now) {
  if (!seen(state, gem.x, gem.y)) return;
  const { x, y } = tileScreen(cam, gem.x, gem.y);
  const cx = x + TILE / 2;
  const cy = y + TILE / 2 + Math.sin(now * 3 + gem.x * 1.7 + gem.y) * 2.5;
  const colors = ['#37e0d8', '#7df0c8', '#c9a7ff', '#ffd76a'];
  const color = colors[Math.floor(gem.hue * colors.length) % colors.length];
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 11);
  ctx.lineTo(cx + 8, cy);
  ctx.lineTo(cx, cy + 11);
  ctx.lineTo(cx - 8, cy);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 11);
  ctx.lineTo(cx + 8, cy);
  ctx.lineTo(cx, cy);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawKey(ctx, state, cam, key, now) {
  if (!seen(state, key.x, key.y)) return;
  const { x, y } = tileScreen(cam, key.x, key.y);
  const cx = x + TILE / 2;
  const cy = y + TILE / 2 + Math.sin(now * 2.6 + key.x) * 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.6);
  ctx.shadowColor = '#ffd76a';
  ctx.shadowBlur = 14;
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(-7, 0, 6.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-1, 0);
  ctx.lineTo(14, 0);
  ctx.moveTo(9, 0);
  ctx.lineTo(9, 6);
  ctx.moveTo(14, 0);
  ctx.lineTo(14, 7);
  ctx.stroke();
  ctx.restore();
}

function drawExit(ctx, state, cam, now) {
  const { level } = state;
  const { x, y } = tileScreen(cam, level.exit.x, level.exit.y);
  const cx = x + TILE / 2;
  const cy = y + TILE / 2;
  const unlocked = state.stats.keysHeld >= level.keys.length;
  ctx.save();
  // Portal halo so the way out is findable at a glance, locked or not.
  const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, TILE * 1.15);
  halo.addColorStop(0, unlocked ? 'rgba(255,63,164,0.55)' : 'rgba(255,63,164,0.32)');
  halo.addColorStop(1, 'rgba(255,63,164,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(x - TILE * 0.7, y - TILE * 0.7, TILE * 2.4, TILE * 2.4);
  ctx.translate(cx, cy);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.strokeStyle = i % 2 ? CYAN : PORTAL;
    ctx.lineWidth = 3.4 - i * 0.7;
    ctx.globalAlpha = 0.95 - i * 0.18;
    const r = 16 - i * 4.6;
    const a0 = now * (1.6 + i * 0.7) + i * 2.1;
    ctx.arc(0, 0, r, a0, a0 + Math.PI * 1.45);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = unlocked ? '#ffe3f2' : '#c9a7b8';
  ctx.beginPath();
  ctx.arc(0, 0, 4.6 + Math.sin(now * 4) * 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Nameplate above the portal.
  const plateW = 64;
  rr(ctx, cx - plateW / 2, y - 24, plateW, 20, 6);
  ctx.fillStyle = unlocked ? PORTAL : '#5e2a44';
  ctx.fill();
  label(ctx, unlocked ? 'EXIT →' : '🔒 EXIT', cx, y - 13.5, 12.5, '#ffffff', 'center', SANS, 800);
}

function drawStartMark(ctx, state, cam) {
  const { level } = state;
  if (!seen(state, level.start.x, level.start.y)) return;
  const { x, y } = tileScreen(cam, level.start.x, level.start.y);
  ctx.strokeStyle = 'rgba(55,224,216,0.75)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(x + 6, y + 6, TILE - 12, TILE - 12);
  ctx.setLineDash([]);
  label(ctx, 'START', x + TILE / 2, y + TILE - 8, 9, '#0e5a58', 'center', SANS, 800);
}

function drawSentry(ctx, state, cam, sentry, now) {
  if (!seen(state, Math.round(sentry.px), Math.round(sentry.py))) return;
  const { x, y } = tileScreen(cam, sentry.px, sentry.py);
  const cx = x + TILE / 2;
  const cy = y + TILE / 2 + Math.sin(now * 3.4 + sentry.phase) * 3;
  ctx.save();
  ctx.shadowColor = '#8b5cf6';
  ctx.shadowBlur = 16;
  const body = ctx.createRadialGradient(cx - 4, cy - 6, 3, cx, cy, 17);
  body.addColorStop(0, '#c4b5fd');
  body.addColorStop(0.55, '#7c4dd8');
  body.addColorStop(1, 'rgba(76,40,160,0.25)');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 16);
  ctx.quadraticCurveTo(cx + 14, cy - 4, cx + 10, cy + 10);
  ctx.quadraticCurveTo(cx + 5, cy + 4, cx, cy + 13);
  ctx.quadraticCurveTo(cx - 5, cy + 4, cx - 10, cy + 10);
  ctx.quadraticCurveTo(cx - 14, cy - 4, cx, cy - 16);
  ctx.fill();
  ctx.shadowBlur = 0;
  // Eyes track the cartographer.
  const look = Math.atan2(state.player.py - sentry.py, state.player.px - sentry.px);
  for (const side of [-1, 1]) {
    const ex = cx + side * 5 + Math.cos(look) * 2;
    const ey = cy - 4 + Math.sin(look) * 2;
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath();
    ctx.arc(ex, ey, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#241047';
    ctx.beginPath();
    ctx.arc(ex + Math.cos(look) * 1.4, ey + Math.sin(look) * 1.4, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlayer(ctx, state, cam, now) {
  const { player } = state;
  const { x, y } = tileScreen(cam, player.px, player.py);
  const bob = player.moving ? Math.abs(Math.sin(now * 13)) * 3 : Math.sin(now * 2.2) * 1;
  const cx = x + TILE / 2;
  const cy = y + TILE / 2 - bob;
  ctx.save();
  if (player.invuln > 0 && Math.floor(now * 10) % 2 === 0) ctx.globalAlpha = 0.45;
  // Ground shadow.
  ctx.fillStyle = 'rgba(60,40,10,0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, y + TILE - 8, 13, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak.
  const cloak = ctx.createLinearGradient(cx, cy - 16, cx, cy + 16);
  cloak.addColorStop(0, '#b8452e');
  cloak.addColorStop(1, '#7e2a1c');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 15);
  ctx.quadraticCurveTo(cx + 13, cy - 6, cx + 11, cy + 14);
  ctx.quadraticCurveTo(cx, cy + 18, cx - 11, cy + 14);
  ctx.quadraticCurveTo(cx - 13, cy - 6, cx, cy - 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,150,0.5)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Hood and face, turned toward travel direction.
  const fx = player.dir.x * 3;
  const fy = player.dir.y * 2;
  ctx.fillStyle = '#8f3524';
  ctx.beginPath();
  ctx.arc(cx + fx * 0.5, cy - 9 + fy * 0.5, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath();
  ctx.arc(cx + fx, cy - 8 + fy, 6.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b1a12';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + fx + side * 2.6, cy - 8.6 + fy, 1.15, 0, Math.PI * 2);
    ctx.fill();
  }
  // Scarf.
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(cx, cy - 2, 7.5, 0.25, Math.PI - 0.25);
  ctx.stroke();
  // Lantern in the leading hand.
  const lx = cx + player.dir.x * 15 + (player.dir.y !== 0 ? 11 : 0);
  const ly = cy + 4 + player.dir.y * 10;
  ctx.shadowColor = AMBER;
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#ffe9b0';
  rr(ctx, lx - 4.5, ly - 6, 9, 12, 2.5);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#6b4a1f';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  if (player.stun > 0) {
    label(ctx, '✦ ✦', cx, cy - 30, 15, '#e64637', 'center', SANS, 800);
  }
}

function drawParticles(ctx, state, cam) {
  for (const p of state.particles) {
    const { x, y } = tileScreen(cam, p.x, p.y);
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.6));
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x + TILE / 2, y + TILE / 2, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloats(ctx, state, cam) {
  for (const f of state.floats) {
    const { x, y } = tileScreen(cam, f.x, f.y);
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    label(ctx, f.text, x + TILE / 2, y - 6 - (1.4 - f.life) * 26, 17, f.color, 'center', SANS, 800);
  }
  ctx.globalAlpha = 1;
}

/** Edge arrow pointing at the exit when the portal is off-screen. */
function drawExitBeacon(ctx, state, cam, now) {
  const { level, player } = state;
  const ex = level.exit.x + 0.5;
  const ey = level.exit.y + 0.5;
  const onScreen = ex > cam.x && ex < cam.x + cam.vw && ey > cam.y && ey < cam.y + cam.vh;
  if (onScreen || state.mode !== 'playing') return;
  const angle = Math.atan2(ey - (player.py + 0.5), ex - (player.px + 0.5));
  const cx = VIEW.x + VIEW.w / 2 + Math.cos(angle) * (VIEW.w / 2 - 44);
  const cy = VIEW.y + VIEW.h / 2 + Math.sin(angle) * (VIEW.h / 2 - 44);
  const pulse = 1 + Math.sin(now * 5) * 0.12;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = 'rgba(20,8,24,0.78)';
  ctx.beginPath();
  ctx.arc(0, 0, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PORTAL;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.rotate(angle);
  ctx.fillStyle = PORTAL;
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(-6, -8);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-6, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  label(ctx, 'EXIT', cx, cy + 32, 11, PORTAL, 'center', SANS, 800);
}

function drawSidebar(ctx, state, now) {
  panel(ctx, SIDE.x, SIDE.y, SIDE.w, SIDE.h);
  const x = SIDE.x + 18;
  label(ctx, 'ATLAS — FILLS AS YOU EXPLORE', x, SIDE.y + 24, 12.5, AMBER, 'left', SANS, 800);
  drawMinimap(ctx, state, now);
  const statsY = SIDE.y + 316;
  const s = state.stats;
  const rows = [
    ['Run time', formatClock(s.totalTime)],
    ['Deaths / resets', String(s.deaths)],
    ['Score', String(s.score)],
    ['Par steps', String(state.level.par)],
    ['Sound', state.muted ? 'muted (M)' : 'on (M)'],
  ];
  rows.forEach(([k, v], i) => {
    const y = statsY + i * 27;
    label(ctx, k, x, y, 14.5, MUTED);
    label(ctx, v, SIDE.x + SIDE.w - 18, y, 15.5, TEXT, 'right', SANS, 700);
  });
  // Stamina bar.
  const barY = statsY + rows.length * 27 + 8;
  label(ctx, 'Sprint stamina (Shift)', x, barY, 13, MUTED);
  rr(ctx, x, barY + 11, SIDE.w - 36, 10, 5);
  ctx.fillStyle = '#1b3448';
  ctx.fill();
  rr(ctx, x, barY + 11, (SIDE.w - 36) * Math.max(0, Math.min(1, state.stamina)), 10, 5);
  ctx.fillStyle = state.stamina > 0.25 ? '#7df0c8' : '#e64637';
  ctx.fill();
  // Objective.
  const objY = barY + 48;
  const need = state.level.keys.length - s.keysHeld;
  const objective = need > 0
    ? 'Find ' + need + ' brass key' + (need > 1 ? 's' : '') + ' to unseal the EXIT portal.'
    : 'The EXIT portal is open — reach the magenta gate!';
  label(ctx, 'OBJECTIVE', x, objY, 11.5, AMBER, 'left', SANS, 800);
  wrapText(ctx, objective, x, objY + 22, SIDE.w - 36, 19, 15, TEXT);
  // Legend.
  const legY = objY + 78;
  const legend = [
    [PORTAL, 'EXIT portal'], ['#ffd76a', 'brass key'], ['#37e0d8', 'gem'],
    ['#8b5cf6', 'ink wisp — avoid'], ['#e64637', 'snare trap'],
  ];
  legend.forEach(([color, text], i) => {
    const lx = x + (i % 2) * 150;
    const ly = legY + Math.floor(i / 2) * 22;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(lx + 6, ly, 5.5, 0, Math.PI * 2);
    ctx.fill();
    label(ctx, text, lx + 18, ly, 13, MUTED);
  });
  label(ctx, 'WASD / arrows · click to pathfind', x, SIDE.y + SIDE.h - 40, 13, MUTED);
  label(ctx, 'P pause · R restart · Enter confirm', x, SIDE.y + SIDE.h - 18, 13, MUTED);
}

function wrapText(ctx, text, x, y, maxW, lineH, size, color) {
  ctx.font = '600 ' + size + 'px ' + SANS;
  const words = text.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      label(ctx, line, x, ly, size, color);
      line = word;
      ly += lineH;
    } else line = trial;
  }
  if (line) label(ctx, line, x, ly, size, color);
}

function drawMinimap(ctx, state, now) {
  const { level, player } = state;
  const boxX = SIDE.x + 18;
  const boxY = SIDE.y + 42;
  const boxW = SIDE.w - 36;
  const boxH = 250;
  rr(ctx, boxX - 4, boxY - 4, boxW + 8, boxH + 8, 10);
  ctx.fillStyle = '#08131e';
  ctx.fill();
  ctx.strokeStyle = '#3a5a70';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  const cell = Math.min(boxW / level.maze.w, boxH / level.maze.h);
  const ox = boxX + (boxW - cell * level.maze.w) / 2;
  const oy = boxY + (boxH - cell * level.maze.h) / 2;
  for (let ty = 0; ty < level.maze.h; ty++) {
    for (let tx = 0; tx < level.maze.w; tx++) {
      const i = ty * level.maze.w + tx;
      if (!level.explored[i]) continue; // uncharted stays ink-dark
      ctx.fillStyle = level.maze.tiles[i] === 1 ? '#1d5b63' : PARCH;
      ctx.fillRect(ox + tx * cell, oy + ty * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
  const dot = (tx, ty, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (tx + 0.5) * cell, oy + (ty + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const gem of level.gems) if (!gem.taken && seen(state, gem.x, gem.y)) dot(gem.x, gem.y, CYAN, 2.6);
  for (const key of level.keys) if (!key.taken && seen(state, key.x, key.y)) dot(key.x, key.y, '#ffd76a', 3.6);
  // The exit is always charted in magenta: worth finding, never hidden.
  const pulse = 4.6 + Math.sin(now * 5) * 1.1;
  ctx.strokeStyle = PORTAL;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ox + (level.exit.x + 0.5) * cell, oy + (level.exit.y + 0.5) * cell, pulse + 3.4, 0, Math.PI * 2);
  ctx.stroke();
  dot(level.exit.x, level.exit.y, PORTAL, pulse);
  label(ctx, 'EXIT', ox + (level.exit.x + 0.5) * cell, oy + (level.exit.y + 0.5) * cell - 15, 11, PORTAL, 'center', SANS, 800);
  dot(level.start.x, level.start.y, CYAN, 3);
  // Player: white core with an amber ring, impossible to lose.
  const px = ox + (player.px + 0.5) * cell;
  const py = oy + (player.py + 0.5) * cell;
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(px, py, 6.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px, py, 3.6, 0, Math.PI * 2);
  ctx.fill();
  label(ctx, 'YOU', px - 16, py + 1, 10.5, '#ffffff', 'right', SANS, 800);
}

function overlay(ctx, alpha = 0.62) {
  ctx.fillStyle = 'rgba(4,10,18,' + alpha + ')';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
}

function drawTitle(ctx, state, now) {
  overlay(ctx, 0.55);
  const w = 760;
  const h = 560;
  const x = (STAGE_W - w) / 2;
  const y = (STAGE_H - h) / 2;
  panel(ctx, x, y, w, h, 'rgba(13,28,42,0.96)');
  label(ctx, '✦  A MAZE-CRAWLING ATLAS  ✦', STAGE_W / 2, y + 52, 14, CYAN, 'center', SANS, 800);
  label(ctx, "The Cartographer's", STAGE_W / 2, y + 108, 54, TEXT, 'center', SERIF, 700);
  label(ctx, 'DESCENT', STAGE_W / 2, y + 162, 62, AMBER, 'center', SERIF, 700);
  wrapCenter(ctx, 'Six drowned vaults hold the pages of a lost atlas. Chart each maze by lantern-light, '
    + 'steal its brass keys, dodge the ink wisps, and escape through the magenta EXIT portal — timed, step-counted, and mapped as you go.',
    STAGE_W / 2, y + 212, 640, 24, 16.5, MUTED);
  const how = [
    ['Move', 'WASD / arrow keys, or click a corridor to pathfind'],
    ['Sprint', 'Hold Shift (stamina drains)'],
    ['Goal', 'Take every brass key, then reach the EXIT portal'],
    ['Danger', 'Ink wisps send you back to START · red snares stun'],
    ['Atlas', 'The map at right fills in as you explore'],
    ['Keys', 'P pause · R restart level · M mute'],
  ];
  how.forEach(([k, v], i) => {
    const ly = y + 292 + i * 30;
    label(ctx, k, x + 150, ly, 15.5, AMBER, 'right', SANS, 800);
    label(ctx, v, x + 172, ly, 15.5, TEXT, 'left');
  });
  const blink = 0.65 + Math.sin(now * 4) * 0.35;
  ctx.globalAlpha = blink;
  label(ctx, 'Press ENTER or click to begin Level 1', STAGE_W / 2, y + h - 38, 20, '#7df0c8', 'center', SANS, 800);
  ctx.globalAlpha = 1;
  void state;
}

function wrapCenter(ctx, text, cx, y, maxW, lineH, size, color) {
  ctx.font = '600 ' + size + 'px ' + SANS;
  const words = text.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      label(ctx, line, cx, ly, size, color, 'center');
      line = word;
      ly += lineH;
    } else line = trial;
  }
  if (line) label(ctx, line, cx, ly, size, color, 'center');
}

function drawPause(ctx, state) {
  overlay(ctx, 0.6);
  panel(ctx, STAGE_W / 2 - 260, STAGE_H / 2 - 150, 520, 300, 'rgba(13,28,42,0.97)');
  label(ctx, 'PAUSED', STAGE_W / 2, STAGE_H / 2 - 92, 42, TEXT, 'center', SERIF, 700);
  label(ctx, 'Level ' + (state.level.index + 1) + ' · ' + state.level.name, STAGE_W / 2, STAGE_H / 2 - 44, 17, CYAN, 'center');
  label(ctx, 'Time ' + formatClock(state.stats.levelTime) + '   ·   Steps ' + state.stats.steps
    + '   ·   Charted ' + Math.round(chartedShare(state.level) * 100) + '%',
  STAGE_W / 2, STAGE_H / 2 - 6, 17, MUTED, 'center');
  label(ctx, 'P / Esc — resume', STAGE_W / 2, STAGE_H / 2 + 48, 18, '#7df0c8', 'center', SANS, 700);
  label(ctx, 'R — restart level        M — mute', STAGE_W / 2, STAGE_H / 2 + 84, 16, MUTED, 'center');
}

function statRows(ctx, rows, cx, y) {
  rows.forEach(([k, v], i) => {
    label(ctx, k, cx - 170, y + i * 32, 17, MUTED, 'left');
    label(ctx, v, cx + 170, y + i * 32, 18, TEXT, 'right', SANS, 800);
  });
}

function drawLevelComplete(ctx, state, now) {
  overlay(ctx, 0.58);
  const done = state.lastResult;
  panel(ctx, STAGE_W / 2 - 320, STAGE_H / 2 - 250, 640, 500, 'rgba(13,28,42,0.97)');
  label(ctx, 'VAULT CHARTED!', STAGE_W / 2, STAGE_H / 2 - 196, 40, AMBER, 'center', SERIF, 700);
  label(ctx, 'Level ' + (done.level + 1) + ' · ' + done.name, STAGE_W / 2, STAGE_H / 2 - 152, 17, CYAN, 'center');
  // Stars pop in one by one.
  for (let i = 0; i < 3; i++) {
    const sx = STAGE_W / 2 + (i - 1) * 72;
    const sy = STAGE_H / 2 - 102;
    const earned = i < done.stars;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.sin(now * 2 + i) * 0.06);
    ctx.fillStyle = earned ? '#ffd76a' : '#2a4256';
    if (earned) { ctx.shadowColor = '#ffd76a'; ctx.shadowBlur = 16; }
    starPath(ctx, 26, 11);
    ctx.fill();
    ctx.restore();
  }
  statRows(ctx, [
    ['Time', formatClock(done.seconds)],
    ['Steps (par ' + done.par + ')', String(done.steps)],
    ['Gems', done.gems + ' / ' + done.gemsTotal],
    ['Atlas charted', Math.round(done.charted * 100) + '%'],
    ['Deaths', String(done.deaths)],
    ['Level score', String(done.score)],
  ], STAGE_W / 2, STAGE_H / 2 - 44);
  const blink = 0.65 + Math.sin(now * 4) * 0.35;
  ctx.globalAlpha = blink;
  label(ctx, done.final ? 'Press ENTER — claim the Atlas' : 'Press ENTER — descend to Level ' + (done.level + 2),
    STAGE_W / 2, STAGE_H / 2 + 196, 20, '#7df0c8', 'center', SANS, 800);
  ctx.globalAlpha = 1;
}

function starPath(ctx, outer, inner) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawVictory(ctx, state, now) {
  overlay(ctx, 0.6);
  panel(ctx, STAGE_W / 2 - 340, STAGE_H / 2 - 260, 680, 520, 'rgba(13,28,42,0.97)');
  label(ctx, '✦ THE ATLAS IS WHOLE ✦', STAGE_W / 2, STAGE_H / 2 - 200, 38, AMBER, 'center', SERIF, 700);
  wrapCenter(ctx, 'Every vault charted, every page recovered. The Deep Charts below the atlas '
    + 'still unroll forever — how far down can your lantern go?',
  STAGE_W / 2, STAGE_H / 2 - 148, 560, 25, 16.5, MUTED);
  statRows(ctx, [
    ['Total time', formatClock(state.stats.totalTime)],
    ['Total steps', String(state.stats.totalSteps)],
    ['Gems gathered', String(state.stats.totalGems)],
    ['Deaths', String(state.stats.deaths)],
    ['Final score', String(state.stats.score)],
  ], STAGE_W / 2, STAGE_H / 2 - 66);
  const blink = 0.65 + Math.sin(now * 4) * 0.35;
  ctx.globalAlpha = blink;
  label(ctx, 'ENTER — endless Deep Charts      R — new descent', STAGE_W / 2, STAGE_H / 2 + 196, 19, '#7df0c8', 'center', SANS, 800);
  ctx.globalAlpha = 1;
}
