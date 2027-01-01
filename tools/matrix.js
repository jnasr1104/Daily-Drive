// For every play vs every defense: what a perfectly led throw to each receiver does.
// Run: node tools/matrix.js   (C=catch %, avg yards, TD %, I=interception %)
const S = require('../sim.js');
for (const id of Object.keys(S.PLAYS).filter(id => S.PLAYS[id].base === id)) {       // mirrored copies behave the same
  const row = [];
  for (const look of ['man', 'zone', 'blitz']) {
    let n = 0, c = 0, y = 0, td = 0, int = 0;
    for (let seed = 1; seed < 400 && n < 320; seed++) {
      const d = S.newDrive(seed * 31); d.los = 40;
      if (S.newPlay(d, id).look !== look) continue;
      for (const T of [0.8, 1.2, 1.6, 2.0, 2.4]) for (let i = 0; i < 4; i++) {
        const s = S.newPlay(d, id); S.snap(s);
        while (s.t < T && s.phase === 'live') S.step(s);
        if (s.phase !== 'live') continue;
        const w = s.wr[i], p = w.hist[w.hist.length - 4], k = 1 / (3 * S.STEP);
        const v = { x: (w.x - p.x) * k, y: (w.y - p.y) * k };
        let at = w;
        for (let j = 0; j < 6; j++) { const f = Math.max(0.35, S.dist(at, s.qb) / S.TUNE.ballSpeed); at = { x: w.x + v.x * f, y: w.y + v.y * f }; }
        S.throwTo(s, at.x, at.y);
        while (s.phase !== 'done') S.step(s);
        n++;
        if (s.result.type === 'int') int++;
        if (s.result.type === 'td') { c++; td++; y += 60; }
        if (s.result.type === 'run') { c++; y += s.result.y - 40; }
      }
    }
    row.push(`${look}: C${(c / n * 100).toFixed(0)} ${(y / (c || 1)).toFixed(0)}yd TD${(td / n * 100).toFixed(0)} I${(int / n * 100).toFixed(0)}`.padEnd(28));
  }
  console.log(id.padEnd(9), row.join(''));
}
