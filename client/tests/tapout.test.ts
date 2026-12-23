// Tap-Out rules version 2 (boards/tapout/README.md "Rules") and the shipped board levels.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BoardLevel, BoardObstacle, BoardOverlay, BoardUnit, Facing } from '../assets/scripts/core/tapout/board';
import { footprint, dirOf } from '../assets/scripts/core/tapout/board';
import { Game } from '../assets/scripts/core/tapout/rules';
import { measure } from '../assets/scripts/core/tapout/metrics';
import { checkLevel } from '../assets/scripts/core/tapout/check';
import { aimedTaps, idle, onRim } from '../assets/scripts/core/tapout/matters';
import { flip } from '../assets/scripts/core/tapout/layout';
import { HEARTS, planFrom, playThoughtless } from '../assets/scripts/core/tapout/players';
import { Rng } from '../assets/scripts/core/rng/rng';
import { kindOf } from '../tools/tapout/first100';
import { ROOT } from './helpers';

/** a unit of `size` facing `f` with its top-left cell at x, y */
function u(x: number, y: number, f: Facing, extra: Partial<BoardUnit> = {}): BoardUnit {
  const size = extra.size ?? 'small';
  return { size, role: 'plain', x, y, ...footprint(size, dirOf(f)), facing: f, ...extra };
}

function game(cols: number, rows: number, units: BoardUnit[], obstacles: BoardObstacle[] = [], overlays: BoardOverlay[] = []): Game {
  return Game.from({ cols, rows, units, obstacles, overlays });
}

describe('tap-out rules', () => {
  it('a unit with a free lane leaves; a blocked one walks up to the blocker and stops (a bump)', () => {
    const g = game(6, 1, [u(0, 0, 'right'), u(4, 0, 'right')]);
    assert.equal(g.tap(1)[0].type, 'exit');
    const ev = g.tap(0);
    assert.equal(ev[0].type, 'exit');
    assert.equal(g.status, 'won');
    const h = game(6, 1, [u(0, 0, 'right'), u(4, 0, 'left')]);
    const b = h.tap(0)[0];
    assert.deepEqual(b, { type: 'bump', unit: 0, steps: 2, hit: 1, block: -1 });
    assert.equal(h.units[0].x, 2);
  });

  it('chain run-out: plain units right behind, same lane and facing, leave in the same tap', () => {
    const g = game(8, 1, [u(4, 0, 'right'), u(2, 0, 'right'), u(0, 0, 'right')]);
    const ev = g.tap(0);
    assert.equal(ev.filter((e) => e.type === 'exit').length, 3);
    assert.equal(g.taps, 1);
    assert.equal(g.status, 'won');
  });

  it('bomb: counts the bumps it makes and takes; the last one loses', () => {
    const g = game(6, 1, [u(0, 0, 'right', { role: 'bomb', bumps: 2 }), u(4, 0, 'left')]);
    g.tap(0);
    assert.equal(g.units[0].bumps, 1);
    g.tap(1);
    assert.equal(g.status, 'lost');
    assert.equal(g.culprit, 0);
  });

  it('timer: runs only after the first tap and loses at 0', () => {
    const g = game(4, 4, [u(0, 0, 'right', { role: 'timer', seconds: 10 }), u(0, 2, 'right')]);
    assert.deepEqual(g.elapse(30), []);
    g.tap(1);
    g.elapse(9);
    assert.equal(g.status, 'play');
    g.elapse(1);
    assert.equal(g.status, 'lost');
  });

  it('sleeper: cannot be tapped until something stops against it', () => {
    const g = game(6, 2, [u(4, 0, 'right', { role: 'sleeper' }), u(0, 0, 'right'), u(0, 1, 'down', { size: 'tiny', role: 'plain' })]);
    assert.equal(g.tap(0)[0].type, 'refuse');
    const ev = g.tap(1);
    assert.ok(ev.some((e) => e.type === 'wake' && e.unit === 0));
    assert.equal(g.tap(0)[0].type, 'exit');
  });

  it('turner: turns round after a bump and can leave the other way', () => {
    const g = game(6, 1, [u(2, 0, 'right', { role: 'turner' }), u(4, 0, 'left')]);
    g.tap(0);
    assert.equal(g.units[0].dir, 3);
    assert.equal(g.tap(0)[0].type, 'exit');
  });

  it('clearer: hazards are walls for others and gone once the clearer has passed', () => {
    const g = game(4, 2, [u(0, 0, 'right', { role: 'clearer' }), u(0, 1, 'right')], [], [{ type: 'hazard', x: 3, y: 1, w: 1, h: 1 }, { type: 'hazard', x: 3, y: 0, w: 1, h: 1 }]);
    assert.equal(g.reach(1).out, false);
    g.tap(0);
    assert.equal(g.hazard[3], 0);
    assert.equal(g.hazard[7], 1);
  });

  it('block: a wall until its line to the edge is free, then it leaves along its heading', () => {
    const g = game(5, 3, [u(0, 1, 'right'), u(4, 0, 'down')], [{ type: 'block', x: 3, y: 1, w: 1, h: 1, facing: 'right' }]);
    assert.equal(g.tap(0)[0].type, 'bump');
    const ev = g.tap(1);
    assert.ok(ev.some((e) => e.type === 'leave'));
    assert.equal(g.tap(0)[0].type, 'exit');
  });

  it('train: the followers walk the leader’s trail round the corner and leave with it, each one counting', () => {
    // leader (2,2) facing up; followers (2,3) facing up and (1,3) facing right, round the corner; a car at (2,0) in the way
    const units: BoardUnit[] = [
      u(2, 2, 'up', { size: 'tiny', role: 'leader', train: 1 }),
      u(2, 3, 'up', { size: 'tiny', role: 'follower', train: 1 }),
      u(1, 3, 'right', { size: 'tiny', role: 'follower', train: 1 }),
      u(2, 0, 'right'),
    ];
    const g = game(4, 4, units);
    assert.equal(g.tap(1)[0].type, 'refuse');
    const ev = g.tap(0);
    assert.ok(ev.some((e) => e.type === 'trail'));
    assert.deepEqual([g.units[2].x, g.units[2].y, g.units[2].dir], [2, 3, 0]);
    g.tap(3);
    const out = g.tap(0);
    assert.equal(out.filter((e) => e.type === 'exit').length, 3);
    assert.equal(g.status, 'won');
  });

  it('cage: the units inside wait until enough others are out', () => {
    const g = game(4, 3, [u(0, 0, 'right'), u(0, 2, 'right')], [], [{ type: 'cage', x: 0, y: 2, w: 2, h: 1, durability: 1 }]);
    assert.equal(g.tap(1)[0].type, 'refuse');
    g.tap(0);
    assert.equal(g.tap(1)[0].type, 'exit');
  });

  it('patrol: steps one cell per tap, walks back at the end of its road, turns back when its next cell is taken', () => {
    const g = game(6, 3, [u(0, 0, 'right', { role: 'patrol', path: [[1, 0], [3, 0]] }), u(5, 1, 'up'), u(0, 2, 'right')]);
    g.tap(2);
    assert.equal(g.units[0].x, 1);
    assert.equal(g.status, 'play');
    g.tap(1);
    assert.equal(g.units[0].x, 2);
  });
});

describe('tap-out rules: pieces carried by units that cannot move yet', () => {
  it('rope: a tied unit refuses taps until the unit holding its rope is out', () => {
    const g = game(6, 4, [u(0, 0, 'right', { role: 'tied', rope: 1 }), u(0, 2, 'right')]);
    assert.deepEqual(g.tap(0), [{ type: 'refuse', unit: 0, why: 'tied' }]);
    const ev = g.tap(1);
    assert.ok(ev.some((e) => e.type === 'untie' && e.unit === 0));
    assert.equal(g.tap(0)[0].type, 'exit');
    assert.equal(g.status, 'won');
  });

  it('a tied or sleeping unit can carry a countdown: it runs while the unit cannot move', () => {
    const g = game(6, 4, [u(0, 0, 'right', { role: 'tied', rope: 1, seconds: 10 }), u(4, 2, 'left'), u(0, 2, 'right')]);
    g.tap(2); // runs into unit 1: a bump, nothing leaves, the rope stays
    g.elapse(9);
    assert.equal(g.status, 'play');
    g.elapse(1);
    assert.equal(g.status, 'lost');
    assert.equal(g.culprit, 0);
  });

  it('a sleeping bomb: the bump that wakes it costs one, the last one explodes', () => {
    const g = game(8, 1, [u(0, 0, 'right'), u(4, 0, 'right', { role: 'sleeper', bumps: 2 })]);
    g.tap(0); // wakes it: 1 left
    assert.equal(g.units[1].asleep, false);
    assert.equal(g.units[1].bumps, 1);
    assert.equal(g.status, 'play');
    const h = game(8, 1, [u(0, 0, 'right'), u(4, 0, 'right', { role: 'sleeper', bumps: 1 })]);
    h.tap(0);
    assert.equal(h.status, 'lost');
  });
});

describe('every piece matters (README "Every piece matters")', () => {
  const L = (units: BoardUnit[], obstacles: BoardObstacle[] = []) => ({ cols: 6, rows: 6, units, obstacles, overlays: [] as BoardOverlay[] });
  it('a large unit must be blocked at the start and right in front of somebody', () => {
    // blocked by the small unit below it, and the unit on the right runs into it: fine
    const ok = L([u(2, 0, 'down', { size: 'large' }), u(2, 3, 'down'), u(4, 1, 'left')]);
    assert.deepEqual(idle(ok, []), []);
    // nobody runs into it
    assert.match(idle(L([u(2, 0, 'down', { size: 'large' }), u(2, 3, 'down')]), []).join(), /large\) stands in nobody's way/);
    // at the edge facing out: one tap and it is gone
    assert.match(idle(L([u(2, 0, 'up', { size: 'large' }), u(4, 1, 'left')]), []).join(), /large\) leaves with the first tap/);
  });
  it('a bomb or timer that can leave with the first tap does nothing', () => {
    assert.match(idle(L([u(0, 0, 'right', { role: 'bomb', bumps: 2 })]), []).join(), /bomb\) leaves with the first tap/);
    assert.match(idle(L([u(0, 0, 'right', { role: 'timer', seconds: 30 })]), []).join(), /timer\) leaves with the first tap/);
  });
  it('aimedTaps: taps aimed only at a unit and whatever stands first in its way, no bump (countdowns, bombs, larges need 3)', () => {
    const L6 = { cols: 6, rows: 6, obstacles: [] as BoardObstacle[], overlays: [] as BoardOverlay[] };
    const units = [u(0, 0, 'right'), u(2, 0, 'down'), u(2, 2, 'right')];
    assert.equal(aimedTaps({ ...L6, units }, 2), 1);
    assert.equal(aimedTaps({ ...L6, units }, 0), 3);
    // head to head: one of them has to bump first
    assert.equal(aimedTaps({ ...L6, units: [u(0, 0, 'right'), u(2, 0, 'left')] }, 0), Infinity);
  });
  it('onRim: the frame round all units is the outside; countdowns, bombs, larges, ducks and mud stay off it', () => {
    const herd = { units: [u(1, 1, 'right'), u(4, 1, 'down'), u(1, 5, 'left'), u(2, 3, 'up')] };
    // frame: x 1..4, y 1..5
    assert.ok(onRim(herd, 1, 1, 2, 1));
    assert.ok(onRim(herd, 4, 3));
    assert.ok(onRim(herd, 0, 3));
    assert.ok(!onRim(herd, 2, 3, 1, 2));
  });
  it('a duck nobody ever runs into does nothing', () => {
    const lone = L([u(0, 0, 'right'), u(0, 4, 'up')], [{ type: 'block', x: 5, y: 3, w: 1, h: 1, facing: 'left' }]);
    assert.match(idle(lone, [0, 1]).join(), /block 0 never stops anybody/);
    const inWay = L([u(0, 0, 'right'), u(0, 4, 'up')], [{ type: 'block', x: 0, y: 2, w: 1, h: 1, facing: 'right' }]);
    assert.ok(!idle(inWay, [0, 1]).some((m) => m.startsWith('block')));
  });
});

describe('tap-out levels (boards/tapout/levels)', () => {
  const dir = join(ROOT, 'boards/tapout/levels');
  const files = readdirSync(dir).filter((f) => /^level_\d{4}\.json$/.test(f)).sort();
  const levels = files.map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as BoardLevel);

  it('numbered 1..N without gaps, every level passes checkLevel (the reference play wins, every piece matters, grade)', () => {
    levels.forEach((b, k) => {
      assert.deepEqual(checkLevel(b, k + 1), [], `level ${k + 1}`);
    });
  });

  it('the first five levels are plain, need no bump and are grade 1–2', () => {
    for (const b of levels.slice(0, 5)) assert.ok(b.difficulty.bumps === 0 && b.difficulty.grade <= 2, `level ${b.level}`);
  });

  it('every mechanic shows up again within a few levels of its first one, and hard levels are marked', () => {
    const intro = JSON.parse(readFileSync(join(ROOT, 'boards/tapout/curriculum.json'), 'utf8')) as { intro: Record<string, number>; hard: number[] };
    for (const b of levels) {
      // a copy keeps the tier of the level it copies (copies test below)
      if (!b.copyOf) assert.equal(b.tier, intro.hard.includes(b.level) ? 'hard' : 'normal', `level ${b.level} tier`);
      for (const [m, at] of Object.entries(intro.intro)) {
        if (b.level === at) assert.ok((b.has ?? []).includes(m), `level ${b.level} should show ${m}`);
        if (b.level < at) assert.ok(!(b.has ?? []).includes(m), `level ${b.level} shows ${m} before level ${at}`);
      }
    }
  });

  it('no level carries a retired mechanic (curriculum.retired: the rope, owner 2026-12-14)', () => {
    const retired = Object.keys((JSON.parse(readFileSync(join(ROOT, 'boards/tapout/curriculum.json'), 'utf8')) as { retired?: Record<string, string> }).retired ?? {});
    assert.ok(retired.includes('rope'));
    for (const b of levels) {
      for (const m of retired) assert.ok(!(b.has ?? []).includes(m), `level ${b.level} has ${m}`);
      assert.ok(!b.units.some((u) => u.role === 'tied'), `level ${b.level} has a tied unit`);
    }
  });

  it('countdowns and bombs on every level from their first show (the difficulty is the order, the time and the bumps)', () => {
    const intro = (JSON.parse(readFileSync(join(ROOT, 'boards/tapout/curriculum.json'), 'utf8')) as { intro: Record<string, number> }).intro;
    for (const b of levels) {
      if (b.level >= intro.timer) assert.ok(b.units.some((x) => x.seconds !== undefined), `level ${b.level} has no countdown`);
      if (b.level >= intro.bomb) assert.ok(b.units.some((x) => x.bumps !== undefined), `level ${b.level} has no bomb`);
    }
  });

  it('levels after 50 are built with the late plan (grade at least late.minGrade) or mirror copies (curriculum "copies"), every tenth copy hard', () => {
    const cur = JSON.parse(readFileSync(join(ROOT, 'boards/tapout/curriculum.json'), 'utf8')) as { copies: { from: number; of: [number, number]; flips: string[] }; late: { minGrade: number } };
    const c = cur.copies;
    const span = c.of[1] - c.of[0] + 1;
    for (const b of levels) {
      if (b.level < c.from) {
        assert.equal(b.copyOf, undefined, `level ${b.level}`);
        continue;
      }
      // built anew after level 100 (build.ts, curriculum.late): not too easy (owner 2026-12-14); 51-100 have lines of their own (next test)
      if (!b.copyOf) {
        assert.ok(b.level <= 100 || b.difficulty.grade >= cur.late.minGrade, `level ${b.level} grade ${b.difficulty.grade}`);
        continue;
      }
      const at = { level: c.of[0] + ((b.level - c.from) % span), flip: c.flips[Math.floor((b.level - c.from) / span) % c.flips.length] };
      assert.deepEqual(b.copyOf, at, `level ${b.level} copyOf`);
      const o = levels[at.level - 1];
      const l = flip({ cols: o.cols, rows: o.rows, units: o.units, obstacles: o.obstacles, overlays: o.overlays }, at.flip);
      assert.deepEqual([b.units, b.obstacles, b.overlays], [l.units, l.obstacles, l.overlays], `level ${b.level} is level ${at.level} flipped ${at.flip}`);
      assert.deepEqual([b.tier, b.has, b.difficulty, b.solution], [o.tier, o.has, o.difficulty, o.solution], `level ${b.level}`);
      assert.equal(b.tier, b.level % 10 === 0 ? 'hard' : 'normal', `level ${b.level} tier`);
    }
  });

  it('levels 1-100: a player who thinks gets through, one who does not is stopped on the hard ones (curriculum "first100", ./run.sh board-craft 1-100 --check)', () => {
    for (const b of levels.slice(0, 100)) {
      const kind = kindOf(b.level);
      const g = Game.from(b);
      assert.ok(planFrom(g), `level ${b.level}: no way through at a thinking pace`);
      // 51-100 are being made anew; until then only 1-50 keep the lines
      if (b.level > 50 || kind !== 'hard') continue;
      // a rough look (the tool plays a hundred games): the line is 2 of 10, chance may double it here
      let won = 0;
      for (let k = 0; k < 12; k++) if (playThoughtless(g, k % 2 ? 'near' : 'glance', new Rng(b.level * 50 + k), HEARTS) === 'won') won++;
      assert.ok(won <= 6, `level ${b.level} (${kind}): won without thinking ${won} of 12 times`);
    }
  });

  it('measure() is deterministic', () => {
    const b = levels[1];
    if (!b) return;
    assert.deepEqual(measure(b, b.solution).difficulty, measure(b, b.solution).difficulty);
  });
});
