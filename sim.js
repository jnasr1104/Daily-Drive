// Daily Drive: game rules and play simulation. No drawing code in here.
// Units are yards and seconds. y runs 0..110, with the goal line at 100.
// There is no randomness during a play: the same throw always gives the same result.
(function (root) {
  const WIDTH = 36, GOAL = 100, BACK = 109, STEP = 1 / 60;

  // Difficulty knobs, all in one place.
  const TUNE = {
    wrSpeed: 7.2, runSpeed: 6.9, cbSpeed: 6.7, zoneSpeed: 6.1, pursuit: 7.25,
    manLag: 0.37, reactDelay: 0.33, ballSpeed: 29, maxThrow: 48,
    rushSpeed: 5.4, shedMin: 3.7, shedMax: 5.6,
    catchRadius: 2.2, breakup: 0.45, hurry: 12, spike: 4,
  };

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const mix = (a, b) => (Math.imul(a ^ 0x9e3779b9, 2654435761) ^ Math.imul(b + 1, 1597334677)) >>> 0;

  // Routes are waypoints relative to the receiver. Positive x means toward the middle.
  // "sit" stops at the last waypoint; otherwise the receiver keeps running.
  const STARTS = [4, 10, 26, 32];
  const R = (pts, sit) => ({ pts, sit: !!sit });
  const PLAYS = {
    slants: { name: 'Slants', kind: 'Quick', routes: [R([[0, 3], [9, 9]]), R([[0, 2], [-7, 4]]), R([[0, 5], [0, 7]], 1), R([[0, 3], [9, 9]])] },
    mesh: { name: 'Mesh', kind: 'Quick', routes: [R([[0, 12], [4, 20]]), R([[3, 4], [20, 5]]), R([[3, 6], [20, 7]]), R([[0, 9], [1, 8]], 1)] },
    stick: { name: 'Stick', kind: 'Quick', routes: [R([[0, 20]]), R([[0, 6], [-5, 6]]), R([[0, 6], [1, 5.5]], 1), R([[0, 5], [8, 10]])] },
    outs: { name: 'Sideline Outs', kind: 'Medium', routes: [R([[2, 10], [-6, 10]]), R([[0, 14], [5, 22]]), R([[0, 7], [-10, 7]]), R([[2, 13], [-6, 13]])] },
    smash: { name: 'Smash', kind: 'Medium', routes: [R([[0, 6], [1, 5]], 1), R([[0, 10], [-9, 20]]), R([[0, 10], [-9, 20]]), R([[0, 6], [1, 5]], 1)] },
    curls: { name: 'Curls', kind: 'Medium', routes: [R([[0, 14], [1, 11]], 1), R([[2, 9], [3, 7]], 1), R([[2, 5], [14, 9]]), R([[0, 14], [1, 11]], 1)] },
    verts: { name: 'Four Verticals', kind: 'Deep', routes: [R([[-1, 30]]), R([[2, 10], [2, 30]]), R([[2, 10], [2, 30]]), R([[-1, 30]])] },
    post: { name: 'Deep Post', kind: 'Deep', routes: [R([[0, 13], [8, 30]]), R([[1, 9], [14, 11]]), R([[0, 5], [-7, 6]]), R([[0, 30]])] },
    hitchgo: { name: 'Hitch & Go', kind: 'Deep', routes: [R([[0, 7], [0.5, 6], [-1, 30]]), R([[0, 8], [10, 12]]), R([[0, 4], [-8, 5]]), R([[0, 7], [0.5, 6], [-1, 30]])] },
  };
  const KINDS = ['Quick', 'Medium', 'Deep'].map(k => Object.keys(PLAYS).filter(p => PLAYS[p].kind === k));

  function route(play, i, los) {
    const side = STARTS[i] < WIDTH / 2 ? 1 : -1;
    const r = PLAYS[play].routes[i];
    const pts = r.pts.map(([x, y]) => ({ x: STARTS[i] + x * side, y: los + y }));
    if (!r.sit) {
      const a = pts.length > 1 ? pts[pts.length - 2] : { x: STARTS[i], y: los };
      const b = pts[pts.length - 1];
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      pts.push({ x: b.x + (b.x - a.x) / d * 40, y: b.y + (b.y - a.y) / d * 40 });
    }
    return pts.map(p => ({ x: Math.max(1, Math.min(WIDTH - 1, p.x)), y: Math.min(BACK - 1, p.y) }));
  }

  // ---------- the drive ----------
  const pick = (r, a) => a[Math.floor(r() * a.length)];
  const TEAMS = ['Harbor City', 'Ironside', 'Redwood', 'Bayou', 'Summit', 'Copper Valley', 'Lakeshore', 'Dust Bowl', 'Northgate', 'Palm Coast'];

  function newDrive(seed) {
    const r = rng(seed);
    const yards = 55 + Math.floor(r() * 26);
    const los = GOAL - yards;
    return {
      seed, los, start: los, first: los + 10, down: 1,
      clock: Math.round(yards * 0.85 + 5 + r() * 18), timeouts: 1 + Math.floor(r() * 3),
      deficit: 4 + Math.floor(r() * 3), opponent: pick(r, TEAMS),
      plays: [], over: null, running: false, pending: false,
    };
  }
  function offers(d) {
    const r = rng(mix(d.seed, d.plays.length * 2 + 1));
    return KINDS.map(k => pick(r, k));
  }

  // Apply a finished play to the drive.
  function applyPlay(d, res) {
    d.pending = false;
    d.clock = Math.max(0, Math.round(d.clock - res.time));
    const gain = Math.round(res.y - d.los);
    d.running = false;
    if (res.type === 'td') {
      d.plays.push({ t: 'td', g: GOAL - d.los });
      d.los = GOAL; d.over = 'td';
      return;
    }
    if (res.type === 'int') { d.plays.push({ t: 'int', g: 0 }); d.over = 'int'; return; }
    if (res.type === 'inc') {
      d.plays.push({ t: 'inc', g: 0 });
      d.down++;
    } else {
      d.los = Math.max(1, Math.min(GOAL - 1, d.los + gain));
      const made = d.los >= d.first;
      d.plays.push({ t: res.type === 'sack' ? 'sack' : made ? 'first' : 'gain', g: gain });
      if (made) { d.down = 1; d.first = Math.min(GOAL, d.los + 10); } else d.down++;
      d.running = !res.oob;
    }
    if (d.down > 4) d.over = 'downs';
    else if (d.clock <= 0) d.over = 'clock';
  }
  // After a play that ends in bounds, the player chooses how to restart.
  function restart(d, how) {
    if (!d.running) return;
    d.running = false;
    if (how === 'timeout' && d.timeouts > 0) { d.timeouts--; return; }
    if (how === 'spike' && d.down < 4) { d.clock -= TUNE.spike; d.down++; d.plays.push({ t: 'spike', g: 0 }); }
    else d.clock -= TUNE.hurry;
    if (d.clock <= 0) { d.clock = 0; d.over = 'clock'; }
  }

  // ---------- one play ----------
  const LOOKS = ['man', 'man', 'zone', 'zone', 'man', 'zone', 'blitz'];

  function newPlay(d, playId) {
    const r = rng(mix(d.seed, d.plays.length * 2 + 2));
    const los = d.los, look = pick(r, LOOKS);
    const s = {
      los, look, playId, t: 0, phase: 'set', acc: 0, ball: null, runner: null, result: null,
      qb: { x: WIDTH / 2, y: los - 6 }, wr: [], ol: [], df: [], jukes: 1, juke: null,
    };
    STARTS.forEach((x, i) => s.wr.push({ x, y: los - 0.5, path: route(playId, i, los), leg: 0, hist: [], i }));
    for (let i = 0; i < 5; i++) s.ol.push({ x: 18 + (i - 2) * 1.9, y: los - 1 });
    for (let i = 0; i < 4; i++) {
      s.df.push({ role: 'rush', x: 18 + (i - 1.5) * 2.2, y: los + 1, shed: TUNE.shedMin + r() * (TUNE.shedMax - TUNE.shedMin) });
    }
    const cap = y => Math.min(y, BACK - 2);
    if (look === 'zone') {
      [[4, 6], [13, 7], [23, 7], [32, 6]].forEach(([x, y]) => s.df.push({ role: 'zone', x, y: cap(los + y), r: 8 }));
      [[7, 17], [18, 19], [29, 17]].forEach(([x, y]) => s.df.push({ role: 'zone', x, y: cap(los + y), r: 10, deep: true }));
    } else {
      STARTS.forEach((x, i) => s.df.push({ role: 'man', x, y: cap(los + (look === 'blitz' ? 3 : 5)), m: i }));
      if (look === 'blitz') {
        const side = r() < 0.5 ? -1 : 1;
        s.df.push({ role: 'rush', x: 18 + side * 6.5, y: los + 2, shed: 0, free: true });
        s.df.push({ role: 'rush', x: 18 - side * 2, y: los + 4, shed: 2.9 });
        s.df.push({ role: 'zone', x: 18, y: cap(los + 16), r: 12, deep: true });
      } else {
        s.df.push({ role: 'zone', x: 18, y: cap(los + 5), r: 6 });
        [[10, 15], [26, 15]].forEach(([x, y]) => s.df.push({ role: 'zone', x, y: cap(los + y), r: 9, deep: true }));
      }
    }
    s.df.forEach(p => { p.hx = p.x; p.hy = p.y; p.stun = 0; });
    return s;
  }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function move(p, tx, ty, speed, dt) {
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy), m = speed * dt;
    if (d <= m) { p.x = tx; p.y = ty; return true; }
    p.x += dx / d * m; p.y += dy / d * m;
    return false;
  }
  function snap(s) { if (s.phase === 'set') s.phase = 'live'; }

  function throwTo(s, x, y) {
    if (s.phase !== 'live') return;
    let dx = x - s.qb.x, dy = y - s.qb.y;
    const d = Math.hypot(dx, dy) || 1, k = Math.min(1, TUNE.maxThrow / d);
    const to = { x: s.qb.x + dx * k, y: s.qb.y + dy * k };
    s.ball = { from: { ...s.qb }, to, t: 0, dur: Math.max(0.35, d * k / TUNE.ballSpeed), x: s.qb.x, y: s.qb.y, h: 0 };
    s.phase = 'air';
    s.target = s.wr.reduce((a, b) => (dist(a, to) < dist(b, to) ? a : b));
  }
  function juke(s, dir) {
    if (s.phase !== 'run' || s.juke || s.jukes <= 0) return false;
    s.jukes--;
    s.juke = { dir, t: 0.28 };
    s.df.forEach(p => { if (dist(p, s.runner) < 3.5) p.stun = 0.7; });
    return true;
  }
  function finish(s, type, y, extra) {
    s.phase = 'done';
    s.result = Object.assign({ type, y, time: s.t }, extra);
  }

  function step(s) {
    if (s.phase === 'set' || s.phase === 'done') return;
    const dt = STEP, T = TUNE;
    s.t += dt;

    // Receivers
    for (const w of s.wr) {
      if (w === s.runner) continue;
      w.hist.push({ x: w.x, y: w.y });
      if (s.phase === 'run') continue;
      if (s.phase === 'air' && w === s.target && dist(w, s.ball.to) < 6.5) { move(w, s.ball.to.x, s.ball.to.y, T.wrSpeed, dt); continue; }
      const g = w.path[w.leg];
      if (g && move(w, g.x, g.y, T.wrSpeed, dt)) w.leg++;
    }

    // Defenders
    for (const p of s.df) {
      if (p.stun > 0) { p.stun -= dt; continue; }
      if (s.phase === 'run') {
        const lead = Math.min(1, dist(p, s.runner) / 14);
        move(p, s.runner.x, s.runner.y + lead * T.runSpeed, p.role === 'rush' ? 5 : T.pursuit, dt);
      } else if (p.role === 'rush') {
        if (s.phase === 'air') continue;
        if (p.free || s.t > p.shed) move(p, s.qb.x, s.qb.y, p.free ? 4.1 : T.rushSpeed, dt);
        else move(p, 18 + (p.hx - 18) * 1.1, s.los - 0.1 - s.t * 0.55, 2, dt);
      } else if (s.phase === 'air' && s.ball.t > T.reactDelay && dist(p, s.ball.to) < (p.deep ? 11 : 6)) {
        move(p, s.ball.to.x, s.ball.to.y, T.cbSpeed, dt);
      } else if (p.role === 'man') {
        const w = s.wr[p.m], h = w.hist, q = h[Math.max(0, h.length - Math.round(T.manLag / STEP))];
        move(p, q.x, Math.max(q.y + 1.2, Math.min(p.hy, w.y + 3)), T.cbSpeed, dt);
      } else {
        let best = null, bd = p.r;
        for (const w of s.wr) {
          const d = Math.hypot(w.x - p.hx, w.y - p.hy);
          if (d < bd) { bd = d; best = w; }
        }
        // Deep defenders refuse to let anyone behind them.
        const deepest = p.deep ? Math.max(...s.wr.filter(w => Math.abs(w.x - p.hx) < 9).map(w => w.y + 4), p.hy) : 0;
        if (p.deep) move(p, best ? (best.x + p.hx) / 2 : p.hx, Math.min(BACK - 1, deepest), T.wrSpeed, dt);
        else move(p, best ? best.x : p.hx, best ? best.y + 0.8 : p.hy, best ? T.zoneSpeed * 0.85 : 4, dt);
      }
    }
    s.ol.forEach((o, i) => move(o, 18 + (i - 2) * 2.1, s.los - 1.2 - Math.min(s.t, 3.5) * 0.55, 2, dt));

    if (s.phase === 'live') {
      if (s.df.some(p => p.role === 'rush' && dist(p, s.qb) < 1.1)) finish(s, 'sack', s.qb.y);
    } else if (s.phase === 'air') {
      const b = s.ball;
      b.t += dt;
      const k = Math.min(1, b.t / b.dur);
      b.x = b.from.x + (b.to.x - b.from.x) * k;
      b.y = b.from.y + (b.to.y - b.from.y) * k;
      b.h = Math.sin(k * Math.PI) * b.dur * b.dur * 2.6 + 1;
      if (k >= 1) land(s);
    } else if (s.phase === 'run') {
      const r = s.runner;
      let vx = 0;
      if (s.juke) { vx = s.juke.dir * 13; s.juke.t -= dt; if (s.juke.t <= 0) s.juke = null; }
      r.x += vx * dt;
      r.y += T.runSpeed * dt;
      s.ball.x = r.x; s.ball.y = r.y;
      if (r.y >= GOAL) finish(s, 'td', GOAL);
      else if (r.x <= 0 || r.x >= WIDTH) finish(s, 'run', r.y, { oob: true });
      else if (s.df.some(p => p.stun <= 0 && dist(p, r) < 1)) finish(s, 'run', r.y);
    }
  }

  function land(s) {
    const to = s.ball.to, w = s.target;
    const inb = to.x > 0 && to.x < WIDTH && to.y < BACK + 1;
    const dr = dist(w, to);
    const dd = Math.min(...s.df.filter(p => p.role !== 'rush').map(p => dist(p, to)));
    if (!inb) return finish(s, 'inc', s.los, { why: 'Out of bounds' });
    if (dr > TUNE.catchRadius) {
      if (dd < 0.6) return finish(s, 'int', to.y);
      return finish(s, 'inc', s.los, { why: 'Nobody there' });
    }
    if (dd - dr < -1.6 && dd < 0.6) return finish(s, 'int', to.y);
    if (dd - dr < TUNE.breakup) return finish(s, 'inc', s.los, { why: 'Broken up' });
    s.runner = w;
    s.phase = 'run';
    if (w.y >= GOAL) finish(s, 'td', GOAL);
  }

  root.Sim = { WIDTH, GOAL, BACK, STEP, TUNE, PLAYS, STARTS, rng, mix, route, newDrive, offers, applyPlay, restart, newPlay, snap, throwTo, juke, step, dist };
  if (typeof module !== 'undefined') module.exports = root.Sim;
})(typeof window !== 'undefined' ? window : globalThis);
