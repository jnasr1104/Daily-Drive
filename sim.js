// Daily Drive: game rules and play simulation. No drawing code in here.
// Units are yards and seconds. y runs 0..110, with the goal line at 100.
// There is no randomness during a play: the same throw always gives the same result.
(function (root) {
  const WIDTH = 36, GOAL = 100, BACK = 109, STEP = 1 / 60;

  // Difficulty knobs, all in one place.
  const TUNE = {
    wrSpeed: 7.2, runSpeed: 6.9, cbSpeed: 6.7, zoneSpeed: 6.1, pursuit: 7.25,
    manLag: 0.37, reactDelay: 0.33, ballSpeed: 29, maxThrow: 48,
    rushSpeed: 5.4, shedMin: 4.5, shedMax: 6.6, blitzShed: 3.5,             // seconds the line holds a pass rusher
    burst: 1.3,                                            // once the ball is thrown, the closest receiver speeds up this much to get to it
    catchRadius: 2.2, breakup: 0.45,
    spike: 2, lineUp: 3,                                   // seconds it takes to spike the ball, or to line up for a play while the clock runs
    clutch: 10,                                            // in the last seconds, only time you spend yourself comes off the clock
    // running plays
    backSpeed: 7, cut: 6.2, turn: 22, cutCost: 0.8,                      // turn: how sharply tacklers can change direction
    // after a catch: how fast receivers cut, how quickly they plant and go, and the speed a cut costs them
    wrCut: 7, wrSnap: 80, wrCost: 0.5,
    rushIn: 5, wrTurn: 16,                                 // tacklers arrive at this speed, and turn this sharply
    lineHold: 2.7, blockHold: 2.45, read: 0.85, chase: 6, chaseLine: 4.8,
    // field goals: aim swings this many degrees each way, in this many seconds
    swing: 14, swingTime: 1.9, powerTime: 1.7,
    windMax: 15, windPush: 0.2, windCarry: 0.008,          // top speed in mph; sideways push and extra (or lost) distance for each mph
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
  const STARTS = [4, 10, 26, 32], TRIPS = [4, 21, 26.5, 32], TIGHT = [8, 12.5, 23.5, 28];
  const R = (pts, sit) => ({ pts, sit: !!sit });
  const PLAYS = {
    slants: { name: 'Slants', kind: 'Quick', routes: [R([[0, 3], [9, 9]]), R([[0, 2], [-7, 4]]), R([[0, 5], [0, 7]], 1), R([[0, 3], [9, 9]])] },
    mesh: { name: 'Mesh', kind: 'Quick', routes: [R([[0, 12], [4, 20]]), R([[3, 4], [20, 5]]), R([[3, 6], [20, 7]]), R([[0, 9], [1, 8]], 1)] },
    stick: { name: 'Stick', kind: 'Quick', routes: [R([[0, 20]]), R([[0, 6], [-5, 6]]), R([[0, 6], [1, 5.5]], 1), R([[0, 5], [8, 10]])] },
    outs: { name: 'Sideline Outs', kind: 'Medium', routes: [R([[2, 10], [-6, 10]]), R([[0, 14], [5, 22]]), R([[0, 7], [-10, 7]]), R([[2, 13], [-6, 13]])] },
    smash: { name: 'Smash', kind: 'Medium', routes: [R([[0, 6], [1, 5]], 1), R([[0, 10], [-9, 20]]), R([[0, 10], [-9, 20]]), R([[0, 6], [1, 5]], 1)] },
    curls: { name: 'Curls', kind: 'Medium', routes: [R([[0, 14], [1, 11]], 1), R([[2, 9], [3, 7]], 1), R([[2, 5], [14, 9]]), R([[0, 14], [1, 11]], 1)] },
    hitches: { name: 'Quick Hitches', kind: 'Quick', routes: [R([[0, 6], [0.5, 5]], 1), R([[0, 7], [0.5, 6]], 1), R([[0, 7], [0.5, 6]], 1), R([[0, 6], [0.5, 5]], 1)] },
    shallow: { name: 'Shallow Cross', kind: 'Quick', at: TRIPS, routes: [R([[1, 3], [22, 5]]), R([[0, 9], [7, 11]]), R([[0, 5], [0.5, 6]], 1), R([[0, 20]])] },
    flats: { name: 'Slant & Flat', kind: 'Quick', at: TIGHT, routes: [R([[0, 3], [8, 9]]), R([[0, 1], [-8, 4]]), R([[0, 1], [-8, 4]]), R([[0, 3], [8, 9]])] },
    digs: { name: 'Dig Routes', kind: 'Medium', routes: [R([[0, 12], [16, 12]]), R([[0, 4], [-6, 5]]), R([[0, 20]]), R([[0, 9], [14, 9]])] },
    flood: { name: 'Flood', kind: 'Medium', at: TRIPS, routes: [R([[0, 9], [10, 11]]), R([[0, 12], [-10, 14]]), R([[0, 3], [-8, 4]]), R([[0, 28]])] },
    comeback: { name: 'Comebacks', kind: 'Medium', routes: [R([[0, 15], [-2, 12]], 1), R([[0, 6], [8, 8]]), R([[0, 11], [1, 9]], 1), R([[0, 15], [-2, 12]], 1)] },
    corners: { name: 'Deep Corners', kind: 'Deep', at: TIGHT, routes: [R([[0, 13], [-7, 25]]), R([[0, 6], [9, 7]]), R([[0, 9], [4, 24]]), R([[0, 13], [-7, 25]])] },
    swtch: { name: 'Switch Verticals', kind: 'Deep', routes: [R([[5, 7], [6, 30]]), R([[-5, 7], [-6, 30]]), R([[-5, 7], [-6, 30]]), R([[5, 7], [6, 30]])] },
    shot: { name: 'Trips Shot', kind: 'Deep', at: TRIPS, routes: [R([[0, 12], [11, 30]]), R([[0, 7], [-9, 9]]), R([[0, 14], [5, 30]]), R([[0, 30]])] },
    verts: { name: 'Four Verticals', kind: 'Deep', routes: [R([[-1, 30]]), R([[2, 10], [2, 30]]), R([[2, 10], [2, 30]]), R([[-1, 30]])] },
    post: { name: 'Deep Post', kind: 'Deep', routes: [R([[0, 13], [8, 30]]), R([[1, 9], [14, 11]]), R([[0, 5], [-7, 6]]), R([[0, 30]])] },
    hitchgo: { name: 'Hitch & Go', kind: 'Deep', routes: [R([[0, 7], [0.5, 6], [-1, 30]]), R([[0, 8], [10, 12]]), R([[0, 4], [-8, 5]]), R([[0, 7], [0.5, 6], [-1, 30]])] },
  };
  // Every pass can also come mirrored, left to right.
  for (const id of Object.keys(PLAYS)) {
    const p = PLAYS[id]; p.base = id; p.at = p.at || STARTS;
    PLAYS[id + 'M'] = { ...p, at: p.at.map(x => WIDTH - x).reverse(), routes: [...p.routes].reverse() };
  }
  // Running plays: where the gap opens, in yards from the middle. Each one goes left or right.
  // delay: a late handoff. fake: the back starts the other way first. Both keep defenders guessing longer.
  const RUNS = {};
  for (const [base, name, hole, more] of [
    ['inside', 'Inside Run', 1.8], ['tackle', 'Off Tackle', 5], ['sweep', 'Sweep', 11],
    ['draw', 'Draw', 2.5, { delay: 0.85, read: 0.55 }], ['counter', 'Counter', 6, { fake: true, read: 0.45 }], ['toss', 'Toss', 14, { delay: 0.2 }],
  ]) for (const [side, word] of [[-1, 'Left'], [1, 'Right']]) RUNS[base + word[0]] = { base, name: `${name} ${word}`, hole: hole * side, side, delay: 0.35, read: 0, ...more };
  const KINDS = ['Quick', 'Medium', 'Deep'].map(k => Object.keys(PLAYS).filter(p => PLAYS[p].kind === k));

  function route(play, i, los) {
    const x0 = PLAYS[play].at[i], side = x0 < WIDTH / 2 ? 1 : -1;
    const r = PLAYS[play].routes[i];
    const pts = r.pts.map(([x, y]) => ({ x: x0 + x * side, y: los + y }));
    if (!r.sit) {
      const a = pts.length > 1 ? pts[pts.length - 2] : { x: x0, y: los };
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
    const los = GOAL - yards, extra = r() * 18, timeouts = 1 + Math.floor(r() * 3), deficit = Math.floor(r() * 7);   // 0 is a tie game
    return {
      seed, los, start: los, first: los + 10, down: 1,
      clock: Math.round(yards * 0.85 - 5 + extra - (deficit <= 2 ? 16 : 0)),   // less time when a field goal is enough
      timeouts, deficit, opponent: pick(r, TEAMS),
      plays: [], over: null, running: false, pending: false,
    };
  }
  // One run, then two different kinds of pass. Nothing offered on one down comes back on the next.
  function offers(d) {
    let last = [], ids = [];
    for (let n = 0; n <= d.plays.length; n++) {
      const r = rng(mix(d.seed, n * 2 + 1)), skip = Math.floor(r() * 3);
      const from = (book, list) => pick(r, list.filter(id => !last.includes(book[id].base)));
      ids = [from(RUNS, Object.keys(RUNS)), ...KINDS.filter((_, i) => i !== skip).map(k => from(PLAYS, k))];
      last = ids.map(id => (RUNS[id] || PLAYS[id]).base);
    }
    return ids;
  }
  // A field goal is offered past midfield, when its 3 points would win the game.
  const kickYards = d => GOAL - d.los + 17;
  const canKick = d => !d.over && d.deficit <= 2 && d.los > 50;

  // Apply a finished play to the drive.
  function applyPlay(d, res) {
    d.pending = false;
    d.clock = Math.max(0, d.clock - res.time);
    const gain = Math.round(res.y - d.los);
    d.running = false;
    if (res.type === 'td') {
      d.plays.push({ t: 'td', g: GOAL - d.los });
      d.los = GOAL; d.over = 'td';
      return;
    }
    if (res.type === 'fg' || res.type === 'miss') {
      d.plays.push({ t: res.type, g: kickYards(d) });
      d.over = res.type;
      return;
    }
    if (res.type === 'int') { d.plays.push({ t: 'int', g: 0 }); d.over = 'int'; return; }
    if (res.type === 'inc') {
      d.plays.push({ t: 'inc', g: 0 });
      d.down++;
    } else {
      const from = d.los;
      d.los = Math.max(1, Math.min(GOAL - 1, d.los + gain));
      const made = d.los >= d.first;
      d.plays.push({ t: res.type === 'sack' ? 'sack' : made ? 'first' : 'gain', g: d.los - from });
      if (made) { d.down = 1; d.first = Math.min(GOAL, d.los + 10); } else d.down++;
      d.running = !res.oob;
    }
    if (d.down > 4) d.over = 'downs';
    else if (d.clock <= 0) d.over = 'clock';
  }
  // After a play that ends in bounds (or a sack) the clock keeps running until the next snap,
  // unless you call timeout or spike the ball. Incomplete passes and going out of bounds stop it.
  function tick(d, seconds) {                                // returns true when time runs out
    if (!d.running || d.over) return false;
    d.clock = Math.max(0, d.clock - seconds);
    if (d.clock > 0) return false;
    d.running = false; d.over = 'clock';
    return true;
  }
  // Time that passes without you (the result message, lining up) never takes the clock below the clutch mark.
  const freeTime = (d, seconds) => Math.max(0, Math.min(seconds, d.clock - TUNE.clutch));
  const drain = (d, seconds) => tick(d, freeTime(d, seconds));
  const canSpike = d => d.running && d.down < 4 && d.clock > TUNE.spike;
  function stopClock(d, how) {
    if (how === 'timeout' && d.running && d.timeouts > 0) d.timeouts--;
    else if (how === 'spike' && canSpike(d)) { d.clock -= TUNE.spike; d.down++; d.plays.push({ t: 'spike', g: 0 }); }
    else return;
    d.running = false;
  }

  // ---------- one play ----------
  const LOOKS = ['man', 'man', 'zone', 'zone', 'man', 'zone', 'blitz'];

  function newPlay(d, playId) {
    const r = rng(mix(d.seed, d.plays.length * 2 + 2));
    const los = d.los, look = pick(r, LOOKS);
    const s = {
      los, look, playId, t: 0, phase: 'set', acc: 0, ball: null, runner: null, result: null,
      qb: { x: WIDTH / 2, y: los - 6 }, wr: [], ol: [], df: [], steer: null, vx: 0,
    };
    const rush = RUNS[playId], at = rush ? STARTS : PLAYS[playId].at;
    at.forEach((x, i) => s.wr.push({ x, y: los - 0.5, path: rush ? [] : route(playId, i, los), leg: 0, hist: [], i }));
    for (let i = 0; i < 5; i++) s.ol.push({ x: 18 + (i - 2) * 1.9, y: los - 1 });
    for (let i = 0; i < 4; i++) {
      s.df.push({ role: 'rush', x: 18 + (i - 1.5) * 2.2, y: los + 1, shed: TUNE.shedMin + r() * (TUNE.shedMax - TUNE.shedMin) });
    }
    const cap = y => Math.min(y, BACK - 2);
    if (look === 'zone') {
      [[4, 6], [13, 7], [23, 7], [32, 6]].forEach(([x, y]) => s.df.push({ role: 'zone', x, y: cap(los + y), r: 8 }));
      [[7, 17], [18, 19], [29, 17]].forEach(([x, y]) => s.df.push({ role: 'zone', x, y: cap(los + y), r: 10, deep: true }));
    } else {
      at.forEach((x, i) => s.df.push({ role: 'man', x, y: cap(los + (look === 'blitz' ? 3 : 5)), m: i }));
      if (look === 'blitz') {
        const side = r() < 0.5 ? -1 : 1;
        s.df.push({ role: 'rush', x: 18 + side * 6.5, y: los + 2, shed: 0, free: true });
        s.df.push({ role: 'rush', x: 18 - side * 2, y: los + 4, shed: TUNE.blitzShed });
        s.df.push({ role: 'zone', x: 18, y: cap(los + 16), r: 12, deep: true });
      } else {
        s.df.push({ role: 'zone', x: 18, y: cap(los + 5), r: 6 });
        [[10, 15], [26, 15]].forEach(([x, y]) => s.df.push({ role: 'zone', x, y: cap(los + y), r: 9, deep: true }));
      }
    }
    s.df.forEach(p => { p.hx = p.x; p.hy = p.y; p.vx = 0; p.vy = 0; });
    if (rush) {
      s.rush = rush; s.hole = 18 + rush.hole + (r() - 0.5) * 2;
      s.rb = { x: 18 - rush.side * (rush.fake ? -2.6 : 2.6), y: los - 6.2 };
      s.df.forEach(p => { p.held = 0; p.hold = (p.role === 'rush' ? TUNE.lineHold : TUNE.blockHold) * (0.75 + r() * 0.5); p.read = TUNE.read * (0.8 + r() * 0.5) + (p.role === 'rush' ? 0 : rush.read); if (p.role === 'rush') p.hold += rush.delay - 0.35; });
      // Everyone blocks the nearest defender nobody else has: linemen first, then receivers.
      const taken = new Set();
      for (const b of [...s.ol, ...s.wr].sort((p, q) => s.ol.includes(q) - s.ol.includes(p) || Math.abs(p.x - s.hole) - Math.abs(q.x - s.hole))) {
        const lineman = s.ol.includes(b);
        const open = s.df.filter(p => !taken.has(p) && !p.deep).sort((p, q) => (lineman ? (q.role === 'rush') - (p.role === 'rush') : 0) || dist(p, b) - dist(q, b));
        b.mate = open[0] || null;
        if (b.mate) taken.add(b.mate);
      }
    }
    return s;
  }

  // ---------- field goals ----------
  // Each drive has one wind, the same for everyone. dir counts eighths of a turn: 0 blows toward the posts, 2 right, 4 back, 6 left.
  function windFor(d) {
    const r = rng(mix(d.seed, 501)), mph = Math.round(r() * TUNE.windMax), dir = Math.floor(r() * 8), a = dir * Math.PI / 4;
    return { mph, dir, x: Math.round(Math.sin(a) * 1e6) / 1e6 * mph, y: Math.round(Math.cos(a) * 1e6) / 1e6 * mph };
  }
  // How far the wind has pushed the ball sideways. It builds up in the air, so long kicks bend the most.
  const KICK_SPEED = 30;
  const drift = (s, gone) => TUNE.windPush * s.wind.x * (gone / KICK_SPEED) ** 2 / 2;
  const carryBy = s => 1 + s.wind.y * TUNE.windCarry;
  function newKick(d) {
    const los = d.los, s = {
      wind: windFor(d), los, kick: true, yards: kickYards(d), phase: 'aim', t: 0, w: 0, angle: TUNE.swing, power: 0, ball: null, runner: null, result: null,
      qb: { x: 16.6, y: los - 8.6 }, rb: { x: 19, y: los - 7 }, wr: [], ol: [], df: [],
    };
    for (let i = 0; i < 7; i++) s.ol.push({ x: 18 + (i - 3) * 1.9, y: los - 1 });
    for (let i = 0; i < 8; i++) s.df.push({ role: 'rush', x: 18 + (i - 3.5) * 1.9, y: los + 1 });
    return s;
  }
  // How hard the kick has to be, from 0 to 1.
  const needPower = s => Math.max(0.05, Math.min(0.95, ((s.yards + 1) / carryBy(s) - 25) / 44));
  function tapKick(s) {                                     // first tap sets the aim, second sets the power
    if (s.phase === 'aim') { s.phase = 'power'; s.w = 0; s.power = 0; }
    else if (s.phase === 'power') {
      s.phase = 'kick';
      s.ball = { x: 18, y: s.los - 7, h: 0, gone: 0 };
    }
  }
  function stepKick(s) {
    if (s.phase === 'aim') { s.w += STEP; s.angle = TUNE.swing * Math.cos(s.w / TUNE.swingTime * 2 * Math.PI); return; }
    if (s.phase === 'power') { s.w += STEP; const u = s.w / TUNE.powerTime % 1; s.power = u < 0.5 ? u * 2 : 2 - u * 2; return; }
    s.t += STEP;
    const b = s.ball, enough = s.power >= needPower(s), flies = (25 + s.power * 44) * carryBy(s), range = enough ? Math.max(flies, s.yards + 1) : flies, a = s.angle * Math.PI / 180;
    b.gone += KICK_SPEED * STEP;
    b.x = 18 + Math.tan(a) * b.gone + drift(s, b.gone); b.y = s.los - 7 + b.gone;
    b.h = Math.max(0, 36 * b.gone / range * (1 - b.gone / range));
    s.df.forEach(p => move(p, 18 + (p.x - 18) * 0.9, s.los - 2, 1.5, STEP));
    s.qb.y = Math.min(s.los - 7.6, s.qb.y + 3 * STEP);
    const straight = Math.tan(a) * s.yards, at = straight + drift(s, s.yards), off = Math.abs(at);
    if (!enough) { if (b.gone >= range) finish(s, 'miss', s.los, { why: s.power >= (s.yards - 24) / 44 ? 'Short, held up by the wind' : 'Short' }); }
    else if (b.gone >= s.yards) {
      if (off < 3) finish(s, 'fg', s.los);
      else if (off < 3.5) finish(s, 'miss', s.los, { why: 'Off the upright' });
      else finish(s, 'miss', s.los, { why: (at < 0 ? 'Wide left' : 'Wide right') + (Math.abs(straight) < 3 ? ', the wind took it' : '') });
    }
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
  // Whoever has the ball always runs forward. s.steer is the x he heads for; cutting hard costs forward speed.
  function carry(s, top, ahead) {
    const r = s.runner, dt = STEP, to = s.out ? (r.x < WIDTH / 2 ? -9 : WIDTH + 9) : s.steer === null ? ahead : s.steer;
    const [cut, snap, cost] = s.rush ? [TUNE.cut, 32, TUNE.cutCost] : [TUNE.wrCut, TUNE.wrSnap, TUNE.wrCost];
    const want = Math.max(-cut, Math.min(cut, (to - r.x) * 5)), ease = snap * dt;
    s.vx += Math.max(-ease, Math.min(ease, want - s.vx));
    r.x += s.vx * dt;
    r.y += Math.sqrt(top ** 2 - cost * s.vx ** 2) * dt;
    s.ball.x = r.x; s.ball.y = r.y;
  }
  // Crossing the sideline stops the clock. He takes one more step out, but the ball is spotted where he crossed.
  function wentOut(s) {
    const r = s.runner;
    if (!s.out && (r.x <= 0 || r.x >= WIDTH)) s.out = r.y;
    if (s.out && (r.x <= -1 || r.x >= WIDTH + 1)) finish(s, 'run', s.out, { oob: true });
    return !!s.out;
  }
  // Tacklers chase with momentum, so a sharp cut can leave them behind.
  function chase(s, p, r, top, speed) {
    const lead = Math.min(1, dist(p, r) / 14) * top, tx = r.x - p.x, ty = Math.max(r.y, Math.min(Math.max(p.y, r.y + lead * 0.5), r.y + lead)) - p.y;
    const d = Math.hypot(tx, ty) || 1, ax = tx / d * speed - p.vx, ay = ty / d * speed - p.vy, a = Math.hypot(ax, ay) || 1, m = Math.min(a, (s.rush ? TUNE.turn : TUNE.wrTurn) * STEP);
    p.vx += ax / a * m; p.vy += ay / a * m;
    p.x += p.vx * STEP; p.y += p.vy * STEP;
  }
  function finish(s, type, y, extra) {
    s.phase = 'done';
    s.result = Object.assign({ type, y, time: s.t }, extra);
  }

  // ---------- running plays ----------
  function stepRush(s) {
    const dt = STEP, T = TUNE, b = s.rb;
    s.t += dt;
    if (s.phase === 'live') {
      move(b, s.qb.x + Math.sign(b.x - s.qb.x) * 0.7, s.qb.y + 0.4, 6, dt);
      if (s.t >= s.rush.delay) { s.phase = 'run'; s.runner = b; s.ball = { x: b.x, y: b.y }; }
    }
    const blocked = new Set();
    for (const o of [...s.ol, ...s.wr]) {
      const m = o.mate;
      if (!m || m.held >= m.hold) continue;
      const d = dist(m, b) || 1;
      move(o, m.x + (b.x - m.x) / d * 0.9, m.y + (b.y - m.y) / d * 0.9, s.ol.includes(o) ? 4.6 : 6.4, dt);
      if (dist(o, m) < 1.4) blocked.add(m);
    }
    for (const p of s.df) {
      if (blocked.has(p)) {                                 // driven back, and away from the gap
        p.held += dt;
        p.x += (Math.sign(p.x - s.hole) || 1) * (p.role === 'rush' ? 1.5 : 0.6) * dt;
        p.y += 0.5 * dt;
      } else if (s.t < p.read) {
        if (p.role === 'rush') move(p, p.x, s.los - 0.5, 2, dt);
        else if (s.rush.fake) move(p, p.hx - s.rush.side * 3, p.y, 3, dt);      // they bite on the fake
        else if (s.rush.base === 'draw') move(p, p.x, p.hy + 2.5, 2.5, dt);     // they drop back for a pass
      } else {
        chase(s, p, b, T.backSpeed, p.role === 'rush' ? T.chaseLine : T.chase);
      }
    }
    if (s.phase !== 'run') return;
    const faking = s.rush.fake && s.t < s.rush.delay + 0.35;
    carry(s, T.backSpeed, faking ? 18 - s.rush.side * 3 : b.y < s.los + 1 ? s.hole : b.x);
    if (!s.out && b.y >= GOAL) finish(s, 'td', GOAL);
    else if (!wentOut(s) && s.df.some(p => dist(p, b) < (blocked.has(p) ? 0.75 : 1))) finish(s, 'run', b.y);
  }

  function step(s) {
    if (s.phase === 'set' || s.phase === 'done') return;
    if (s.kick) return stepKick(s);
    if (s.rush) return stepRush(s);
    const dt = STEP, T = TUNE;
    s.t += dt;

    // Receivers
    for (const w of s.wr) {
      if (w === s.runner) continue;
      w.hist.push({ x: w.x, y: w.y });
      if (s.phase === 'run') continue;
      if (s.phase === 'air' && w === s.target) { move(w, s.ball.to.x, s.ball.to.y, T.wrSpeed * T.burst, dt); continue; }
      const g = w.path[w.leg];
      if (g && move(w, g.x, g.y, T.wrSpeed, dt)) w.leg++;
    }

    // Defenders
    for (const p of s.df) {
      if (s.phase === 'run') {
        chase(s, p, s.runner, T.runSpeed, p.role === 'rush' ? 5 : T.pursuit);
      } else if (p.role === 'rush') {
        if (s.phase === 'air') continue;
        if (p.free || s.t > p.shed) move(p, s.qb.x, s.qb.y, p.free ? 4.1 : T.rushSpeed, dt);
        else move(p, 18 + (p.hx - 18) * 1.1, s.los - 0.1 - Math.min(s.t, 3.5) * 0.55, 2, dt);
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
      carry(s, T.runSpeed, r.x);
      if (!s.out && r.y >= GOAL) finish(s, 'td', GOAL);
      else if (!wentOut(s) && s.df.some(p => dist(p, r) < 1)) finish(s, 'run', r.y);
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
    s.phase = 'run'; s.caught = w.y;
    // Tacklers arrive at a run, so they overshoot if he cuts.
    for (const p of s.df) { const d = dist(p, w) || 1, v = p.role === 'rush' ? 0 : TUNE.rushIn; p.vx = (w.x - p.x) / d * v; p.vy = (w.y - p.y) / d * v; }
    if (w.y >= GOAL) finish(s, 'td', GOAL);
  }

  root.Sim = { WIDTH, GOAL, BACK, STEP, TUNE, PLAYS, RUNS, STARTS, kickYards, canKick, newKick, tapKick, needPower, windFor, drift, rng, mix, route, newDrive, offers, applyPlay, tick, drain, freeTime, stopClock, canSpike, newPlay, snap, throwTo, step, dist };
  if (typeof module !== 'undefined') module.exports = root.Sim;
})(typeof window !== 'undefined' ? window : globalThis);
