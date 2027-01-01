// Plays many drives with simple bots to check difficulty.
// Run: node tools/balance.js [bot] [drives] [settings to try, as JSON]
// Example: node tools/balance.js decent 400 '{"cbSpeed":6.6}'
const S = require('../sim.js');
const [only, count, tweaks] = process.argv.slice(2);
const { steer, juke, gap = 7, clock = 0, ...tune } = JSON.parse(tweaks || '{}');
Object.assign(S.TUNE, tune);

// skill: throw error in yards, and how much separation the bot waits for.
function drive(seed, bot, log) {
  const d = S.newDrive(seed); d.clock += clock;
  const r = S.rng(seed + 99);
  while (!d.over) {
    if (S.canKick(d) && (S.kickYards(d) < 45 || d.down === 4 || d.clock < 14)) {
      const k = S.newKick(d), late = () => (r() + r() - 1) * bot.tap;
      const into = Math.atan(-S.drift(k, k.yards) * bot.wind / k.yards) * 180 / Math.PI / S.TUNE.swing;
      const aimAt = S.TUNE.swingTime * (1 - Math.acos(into) / (2 * Math.PI)) + late(), powerAt = S.TUNE.powerTime / 2 + late();
      while (k.phase === 'aim') { S.step(k); if (k.w >= aimAt) S.tapKick(k); }
      while (k.phase !== 'done') { S.step(k); if (k.phase === 'power' && k.w >= powerAt) S.tapKick(k); }
      log.plays[k.result.type] = (log.plays[k.result.type] || 0) + 1;
      S.applyPlay(d, k.result);
      continue;
    }
    const ids = S.offers(d);
    const s = S.newPlay(d, ids[Math.floor(r() * 3)]);
    log.looks[s.look] = (log.looks[s.look] || 0) + 1;
    S.snap(s);
    let guard = 0;
    let caught = null;
    while (s.phase !== 'done' && guard++ < 3000) {
      if (!s.rush && s.runner && caught === null) caught = s.runner.y;
      if (!s.rush && s.phase === 'live' && s.t > bot.wait) {
        let best = null, bs = -9;
        for (const w of s.wr) {
          const p = w.hist[Math.max(0, w.hist.length - 12)];
          const v = { x: (w.x - p.x) * 5, y: (w.y - p.y) * 5 };
          const f = S.dist(w, s.qb) / S.TUNE.ballSpeed;
          const at = { x: w.x + v.x * f, y: w.y + v.y * f };
          const sep = Math.min(...s.df.filter(q => q.role !== 'rush').map(q => S.dist(q, at)));
          if (sep > bs && at.x > 1 && at.x < 35) { bs = sep; best = at; }
        }
        if (best && (bs > bot.need || s.t > bot.panic)) {
          const a = r() * 6.28, e = r() * bot.err;
          S.throwTo(s, best.x + Math.cos(a) * e, best.y + Math.sin(a) * e);
        }
      }
      if (s.phase === 'run') {                       // head for the widest gap ahead
        if (juke && !s.rush) {                       // a skilled player: try left, straight and right, keep the best
          if (guard % juke === 0) {
            let best = null, far = -1;
            for (const to of [null, s.runner.x - 12, s.runner.x + 12]) {
              const c = structuredClone(s); c.steer = to;
              for (let n = 0; n < 40 && c.phase !== 'done'; n++) S.step(c);
              c.steer = null; while (c.phase !== 'done') S.step(c);
              if (c.result.y > far + 0.1) { far = c.result.y; best = to; }
            }
            s.steer = best;
          }
        } else if (bot.steer && guard % bot.steer === 0 && (!s.rush || s.rb.y > d.los - 2)) {
          let best = null, room = -1;
          for (let x = Math.max(1, s.runner.x - 8); x <= Math.min(35, s.runner.x + 8); x += 1) {
            const at = { x, y: s.runner.y + 2 + Math.abs(x - s.runner.x) * 0.8 };
            const gap = Math.min(...s.df.map(q => S.dist(q, at))) - Math.abs(x - s.runner.x) * 0.25;
            if (gap > room) { room = gap; best = x; }
          }
          s.steer = best;
        }
      }
      S.step(s);
    }
    if (s.phase !== 'done') throw new Error('play never ended');
    log.plays[s.result.type] = (log.plays[s.result.type] || 0) + 1;
    if (s.rush) { log.runs.n++; log.runs.y += s.result.y - d.los; if (s.result.y - d.los < 1) log.runs.stuffed++; if (s.result.y - d.los > 15) log.runs.big++; }
    else if (s.result.type === 'run') { log.gain += s.result.y - d.los; }
    if (s.result.type === 'td') { const k = s.look + (100 - d.los > 30 ? ' long' : ' short'); log.tds[k] = (log.tds[k] || 0) + 1; }
    if (caught !== null && s.phase === 'done' && ['run', 'td'].includes(s.result.type)) { log.yac.n++; log.yac.y += s.result.y - caught; if (s.result.y - caught > 12) log.yac.big++; }
    S.applyPlay(d, s.result);
    // gap: seconds a person takes to pick a play and snap it
    if (d.running && !d.over) {
      S.drain(d, 1.5);                                        // the result shows before you can act
      if (d.clock < 35) S.stopClock(d, d.timeouts ? 'timeout' : d.clock < gap + 5 && d.down < 3 ? 'spike' : '');
      S.tick(d, gap - 1.5);
      S.drain(d, S.TUNE.lineUp);
    }
  }
  const w = d.deficit <= 2 ? 'kickDays' : 'tdDays';
  log[w] = log[w] || [0, 0]; log[w][1]++; if (d.over === 'td' || d.over === 'fg') log[w][0]++;
  log.over[d.over] = (log.over[d.over] || 0) + 1;
  log.n += d.plays.length;
}

const bots = {
  beginner: { wait: 1.3, need: 2.5, panic: 2.6, err: 4, steer: 0, tap: 0.16, wind: 0.5 },
  decent: { wait: 1.0, need: 3.5, panic: 2.8, err: 2, steer: 18, tap: 0.1, wind: 0.8 },
  expert: { wait: 0.8, need: 4.5, panic: 3.0, err: 0.5, steer: 8, tap: 0.06, wind: 1 },
};
for (const [name, bot] of Object.entries(bots)) {
  if (steer !== undefined) bot.steer = steer;
  if (only && only !== 'all' && only !== name) continue;
  const log = { plays: {}, over: {}, looks: {}, tds: {}, gain: 0, n: 0, yac: { n: 0, y: 0, big: 0 }, runs: { n: 0, y: 0, stuffed: 0, big: 0 } };
  const N = +count || 400;
  for (let i = 0; i < N; i++) drive(i * 7919 + 1, bot, log);
  const pct = (a, b) => Math.round(a / (b || 1) * 100) + '%', R = log.runs, P = log.plays;
  console.log(`${name}: wins ${pct((log.over.td || 0) + (log.over.fg || 0), N)} | tied or down 1-2: ${pct(...log.kickDays)}, down 3-6: ${pct(...log.tdDays)} | ${(log.n / N).toFixed(1)} plays | runs ${(R.y / R.n).toFixed(1)} yd, stuffed ${pct(R.stuffed, R.n)}, 15+ ${pct(R.big, R.n)} | after catch ${(log.yac.y / log.yac.n).toFixed(1)} yd, 12+ ${pct(log.yac.big, log.yac.n)} | kicks good ${pct(P.fg || 0, (P.fg || 0) + (P.miss || 0))} | ends ${JSON.stringify(log.over)}`);
}
