// Plays many drives with simple bots to check difficulty.
// Run: node tools/balance.js [bot] [drives] [settings to try, as JSON]
// Example: node tools/balance.js decent 400 '{"cbSpeed":6.6}'
const S = require('../sim.js');
const [only, count, tweaks] = process.argv.slice(2);
Object.assign(S.TUNE, JSON.parse(tweaks || '{}'));

// skill: throw error in yards, and how much separation the bot waits for.
function drive(seed, bot, log) {
  const d = S.newDrive(seed), r = S.rng(seed + 99);
  while (!d.over) {
    const ids = S.offers(d);
    const s = S.newPlay(d, ids[Math.floor(r() * 3)]);
    log.looks[s.look] = (log.looks[s.look] || 0) + 1;
    S.snap(s);
    let guard = 0;
    while (s.phase !== 'done' && guard++ < 3000) {
      if (s.phase === 'live' && s.t > bot.wait) {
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
      if (s.phase === 'run' && s.df.some(p => S.dist(p, s.runner) < 2)) S.juke(s, s.runner.x < 18 ? 1 : -1);
      S.step(s);
    }
    if (s.phase !== 'done') throw new Error('play never ended');
    log.plays[s.result.type] = (log.plays[s.result.type] || 0) + 1;
    if (s.result.type === 'run') { log.gain += s.result.y - d.los; }
    if (s.result.type === 'td') { const k = s.look + (100 - d.los > 30 ? ' long' : ' short'); log.tds[k] = (log.tds[k] || 0) + 1; }
    S.applyPlay(d, s.result);
    if (d.running && !d.over) S.restart(d, d.timeouts ? 'timeout' : 'hurry');
  }
  log.over[d.over] = (log.over[d.over] || 0) + 1;
  log.n += d.plays.length;
}

const bots = {
  beginner: { wait: 1.3, need: 2.5, panic: 2.6, err: 4 },
  decent: { wait: 1.0, need: 3.5, panic: 2.8, err: 2 },
  expert: { wait: 0.8, need: 4.5, panic: 3.0, err: 0.5 },
};
for (const [name, bot] of Object.entries(bots)) {
  if (only && only !== 'all' && only !== name) continue;
  const log = { plays: {}, over: {}, looks: {}, tds: {}, gain: 0, n: 0 };
  const N = +count || 400;
  for (let i = 0; i < N; i++) drive(i * 7919 + 1, bot, log);
  console.log(name, 'wins', ((log.over.td || 0) / N * 100).toFixed(0) + '%', 'plays/drive', (log.n / N).toFixed(1),
    'avg catch', (log.gain / (log.plays.run || 1)).toFixed(1), JSON.stringify(log.over), JSON.stringify(log.plays), 'TDs', JSON.stringify(log.tds));
}
