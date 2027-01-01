// Daily Drive: coins, goals and uniforms. Rewards only change how the team looks, never how it plays,
// so everyone still gets the same daily drive.
(root => {
  const PAY = { play: 20, win: 100, streakDay: 10, streakMax: 100, practice: 10 };

  // Uniform colors. H helmet, S helmet stripe, J jersey, W number, P pants.
  const KITS = [
    { id: 'classic', name: 'Classic', price: 0, H: '#e02d27', S: '#f7f7f2', J: '#f7f7f2', W: '#e02d27', P: '#e02d27' },
    { id: 'night', name: 'Night Shift', price: 100, H: '#15161a', S: '#ffd23f', J: '#24262c', W: '#ffd23f', P: '#15161a' },
    { id: 'pine', name: 'Pine', price: 150, H: '#0f4a2c', S: '#ffd23f', J: '#f7f7f2', W: '#0f4a2c', P: '#ffd23f' },
    { id: 'tang', name: 'Tangerine', price: 200, H: '#f7f7f2', S: '#ff7a1a', J: '#ff7a1a', W: '#f7f7f2', P: '#f7f7f2' },
    { id: 'violet', name: 'Violet', price: 250, H: '#5b2a9d', S: '#ffd23f', J: '#7a3fd0', W: '#ffd23f', P: '#f7f7f2' },
    { id: 'snow', name: 'Snow Day', price: 300, H: '#ffffff', S: '#9be7ff', J: '#ffffff', W: '#58c4ea', P: '#ffffff' },
    { id: 'gum', name: 'Bubblegum', price: 400, H: '#ff6fb5', S: '#ffffff', J: '#ff9ccd', W: '#ffffff', P: '#ffffff' },
    { id: 'throw', name: 'Throwback', price: 500, H: '#5a3217', S: '#5a3217', J: '#e0a526', W: '#5a3217', P: '#c9a97a' },
    { id: 'neon', name: 'Neon', price: 700, H: '#15161a', S: '#b6ff2e', J: '#b6ff2e', W: '#15161a', P: '#15161a' },
    { id: 'chrome', name: 'Chrome', price: 900, H: '#c9d1da', S: '#15161a', J: '#8d97a3', W: '#ffffff', P: '#c9d1da' },
    { id: 'fire', name: 'Wildfire', price: 1200, H: '#ffd23f', S: '#e02d27', J: '#ff5a1f', W: '#ffd23f', P: '#8f1b16' },
    { id: 'gold', name: 'Solid Gold', price: 2000, H: '#ffd23f', S: '#fff3b8', J: '#e8b21e', W: '#fff3b8', P: '#ffd23f' },
  ];

  // Goals pay out once each. `f` holds the best moments of a finished drive, `s` the daily stats.
  const won = d => d.over === 'td' || d.over === 'fg';
  const GOALS = [
    { id: 'win', name: 'First win', how: 'Win a Daily Drive', pay: 50, met: c => c.s.wins >= 1 },
    { id: 'run', name: 'Ground and pound', how: 'Score a touchdown on a run', pay: 50, met: c => c.f.runTd },
    { id: 'big', name: 'Big play', how: 'Gain 30 yards on one play', pay: 50, met: c => c.f.long >= 30 },
    { id: 'quick', name: 'Blink and miss it', how: 'Win in 3 plays or fewer', pay: 50, met: c => won(c.d) && c.d.plays.length <= 3 },
    { id: 'yac', name: 'Can\'t catch me', how: 'Run 20 yards after a catch', pay: 75, met: c => c.f.yac >= 20 },
    { id: 'kick', name: 'Big leg', how: 'Make a field goal of 50 yards or more', pay: 75, met: c => c.f.kick >= 50 },
    { id: 'late', name: 'Ice in your veins', how: 'Win with 10 seconds or less left', pay: 75, met: c => won(c.d) && c.d.clock <= 10 },
    { id: 'far', name: 'The long way', how: 'Win from 75 yards or more away', pay: 75, met: c => won(c.d) && 100 - c.d.start >= 75 },
    { id: 's3', name: 'Warming up', how: 'Win 3 Daily Drives in a row', pay: 100, met: c => c.s.best >= 3 },
    { id: 'prac', name: 'Gym rat', how: 'Win 10 practice drives', pay: 100, met: c => c.r.practiceWins >= 10 },
    { id: 's7', name: 'Perfect week', how: 'Win 7 Daily Drives in a row', pay: 250, met: c => c.s.best >= 7 },
    { id: 's30', name: 'Legend', how: 'Win 30 Daily Drives in a row', pay: 1000, met: c => c.s.best >= 30 },
  ];

  const fresh = r => ({ coins: 0, goals: [], owned: ['classic'], kit: 'classic', practiceWins: 0, ...r });
  const streakBonus = n => n > 1 ? Math.min(PAY.streakMax, n * PAY.streakDay) : 0;

  // Pays for a finished drive, once. Returns what was earned, as [label, coins] lines.
  function settle(r, d, daily, stats) {
    if (d.paid) return d.paid;
    const s = stats || { wins: 0, best: 0, streak: 0 }, lines = [], win = won(d);
    if (daily) {
      lines.push(win ? ['Win', PAY.win] : ['Drive played', PAY.play]);
      if (win && streakBonus(s.streak)) lines.push([s.streak + ' day streak', streakBonus(s.streak)]);
    } else if (win) { r.practiceWins++; lines.push(['Practice win', PAY.practice]); }
    const c = { d, s, r, f: { long: 0, yac: 0, kick: 0, ...d.best } };
    for (const g of GOALS) if (!r.goals.includes(g.id) && g.met(c)) { r.goals.push(g.id); lines.push([g.name, g.pay]); }
    r.coins += lines.reduce((n, l) => n + l[1], 0);
    return d.paid = lines;
  }
  function buy(r, id) {
    const k = KITS.find(k => k.id === id);
    if (!k) return false;
    if (!r.owned.includes(id)) { if (r.coins < k.price) return false; r.coins -= k.price; r.owned.push(id); }
    r.kit = id;
    return true;
  }
  const api = { PAY, KITS, GOALS, fresh, settle, buy, streakBonus };
  if (typeof module !== 'undefined') module.exports = api; else root.Rewards = api;
})(typeof window !== 'undefined' ? window : globalThis);
