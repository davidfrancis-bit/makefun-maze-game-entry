// Logic tests for The Cartographer's Descent. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng, generateMaze, bfsDistances, bfsPath, floorTiles } from '../game/src/maze.js';
import {
  buildLevel, revealAround, chartedShare, starRating, levelScore,
  formatClock, levelSpec, LEVELS,
} from '../game/src/world.js';

test('seeded rng is deterministic and in range', () => {
  const a = makeRng(42);
  const b = makeRng(42);
  for (let i = 0; i < 200; i++) {
    const v = a();
    assert.equal(v, b());
    assert.ok(v >= 0 && v < 1);
  }
});

test('every generated maze is fully connected', () => {
  for (const seed of [1, 7, 99, 20261212]) {
    for (const [cols, rows] of [[21, 15], [29, 19], [41, 25]]) {
      const maze = generateMaze(cols, rows, makeRng(seed), 0.15);
      const dist = bfsDistances(maze, 1, 1);
      for (const t of floorTiles(maze)) {
        assert.ok(dist[t.y * maze.w + t.x] >= 0, `unreachable floor at ${t.x},${t.y}`);
      }
      // Border stays solid wall.
      for (let x = 0; x < maze.w; x++) {
        assert.equal(maze.tiles[x], 1);
        assert.equal(maze.tiles[(maze.h - 1) * maze.w + x], 1);
      }
    }
  }
});

test('braiding creates loops (more floor than a perfect maze)', () => {
  const perfect = generateMaze(31, 21, makeRng(5), 0);
  const braided = generateMaze(31, 21, makeRng(5), 0.3);
  assert.ok(floorTiles(braided).length > floorTiles(perfect).length);
});

test('bfsPath finds a shortest walkable route and respects blocks', () => {
  const level = buildLevel(2, 20261212);
  const { maze, start, exit } = level;
  const path = bfsPath(maze, start.x, start.y, exit.x, exit.y);
  assert.ok(path && path.length > 0);
  assert.equal(path.length, level.par);
  let at = start;
  for (const step of path) {
    assert.equal(Math.abs(step.x - at.x) + Math.abs(step.y - at.y), 1, 'steps are adjacent');
    assert.equal(maze.tiles[step.y * maze.w + step.x], 0, 'steps stay on floor');
    at = step;
  }
  assert.deepEqual(at, exit);
  const blocked = new Set([exit.x + ',' + exit.y]);
  const dist = bfsDistances(maze, start.x, start.y, blocked);
  assert.equal(dist[exit.y * maze.w + exit.x], -1, 'locked exit is unreachable');
  assert.deepEqual(bfsPath(maze, start.x, start.y, start.x, start.y), []);
});

test('all six vaults are solvable with keys, gems, sentries placed', () => {
  for (let i = 0; i < LEVELS.length; i++) {
    const level = buildLevel(i, 777);
    const spec = levelSpec(i);
    assert.equal(level.keys.length, spec.keys);
    assert.equal(level.gems.length, spec.gems);
    assert.ok(level.sentries.length >= 1);
    assert.ok(level.par > 10, 'exit is a real journey');
    const dist = bfsDistances(level.maze, level.start.x, level.start.y);
    for (const item of [...level.keys, ...level.gems, ...level.traps]) {
      assert.ok(dist[item.y * level.maze.w + item.x] > 0, 'pickup reachable');
      assert.notDeepEqual({ x: item.x, y: item.y }, level.start);
      assert.notDeepEqual({ x: item.x, y: item.y }, level.exit);
    }
    // Same seed rebuilds the identical vault.
    const again = buildLevel(i, 777);
    assert.deepEqual([...again.maze.tiles], [...level.maze.tiles]);
    assert.deepEqual(again.exit, level.exit);
  }
});

test('endless Deep Charts keep scaling past level six', () => {
  const deep = levelSpec(9);
  assert.ok(deep.cols > LEVELS[5].cols);
  assert.match(deep.name, /Deep Chart/);
  const level = buildLevel(9, 3);
  assert.ok(level.par > 10);
});

test('fog reveal fills the atlas monotonically', () => {
  const level = buildLevel(1, 42);
  assert.equal(chartedShare(level), 0);
  const fresh = revealAround(level, level.start.x, level.start.y, 4);
  assert.ok(fresh > 0);
  const afterStart = chartedShare(level);
  assert.ok(afterStart > 0 && afterStart < 0.5);
  // Revealing the same spot again charts nothing new.
  assert.equal(revealAround(level, level.start.x, level.start.y, 4), 0);
  // Walking the solution route charts strictly more.
  const path = bfsPath(level.maze, level.start.x, level.start.y, level.exit.x, level.exit.y);
  for (const step of path) revealAround(level, step.x, step.y, 4);
  assert.ok(chartedShare(level) > afterStart);
  assert.ok(chartedShare(level) <= 1);
});

test('star rating and score reward swift, thorough runs', () => {
  assert.equal(starRating(50, 20, 60), 3);
  assert.equal(starRating(140, 40, 60), 2);
  assert.equal(starRating(400, 300, 60), 1);
  const rich = levelScore({ gems: 9, charted: 0.9, steps: 70, seconds: 30, deaths: 0, par: 80 });
  const poor = levelScore({ gems: 0, charted: 0.3, steps: 300, seconds: 240, deaths: 3, par: 80 });
  assert.ok(rich > poor);
  assert.ok(poor >= 0);
});

test('clock formatting', () => {
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(107), '01:47');
  assert.equal(formatClock(612), '10:12');
  assert.equal(formatClock(-5), '00:00');
});
