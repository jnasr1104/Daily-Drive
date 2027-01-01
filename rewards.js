// Daily Drive: coins, goals, uniforms and fields. Rewards only change how the game looks, never how it plays,
// so everyone still gets the same daily drive.
(root => {
  const PAY = { play: 20, win: 50, streakDay: 10, streakMax: 100, practice: 10 };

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

  // Field colors. turf: the two mowing stripes. end: the end zone you attack, and its checks. own: the one behind you.
  const FIELDS = [
    { id: 'f-grass', name: 'Grass', price: 0, turf: ['#2f7a3b', '#348541'], end: ['#e02d27', '#c92520'], own: ['#2257c9', '#1b48ab'] },
    { id: 'f-night', name: 'Night Game', price: 100, turf: ['#1c4a2b', '#215634'], end: ['#15161a', '#26282e'], own: ['#8a6d12', '#9d7d18'] },
    { id: 'f-autumn', name: 'Autumn', price: 200, turf: ['#6b5f28', '#766a30'], end: ['#d9641e', '#c25516'], own: ['#5a3217', '#6b3d1e'] },
    { id: 'f-sea', name: 'Deep Sea', price: 300, turf: ['#14656f', '#19727d'], end: ['#12324a', '#173d5a'], own: ['#e8604c', '#d4523f'] },
    { id: 'f-desert', name: 'Desert', price: 400, turf: ['#96713c', '#a27c46'], end: ['#9c3f24', '#8a351d'], own: ['#2f6d6a', '#295f5d'] },
    { id: 'f-grape', name: 'Grape', price: 500, turf: ['#4d3a78', '#584389'], end: ['#d85aa6', '#c64c95'], own: ['#2b1f4a', '#36285b'] },
    { id: 'f-black', name: 'Blackout', price: 700, turf: ['#2b2e34', '#33373e'], end: ['#e02d27', '#c92520'], own: ['#5a606a', '#4e545d'] },
    { id: 'f-winter', name: 'Winter', price: 900, turf: ['#6788a0', '#7293ab'], end: ['#1d3f7a', '#254b8d'], own: ['#b8323a', '#a42a32'] },
    { id: 'f-gum', name: 'Cotton Candy', price: 1200, turf: ['#b0578c', '#bb6397'], end: ['#3f9fc4', '#3690b4'], own: ['#7a2f5c', '#89386a'] },
    { id: 'f-arcade', name: 'Arcade', price: 1500, turf: ['#15152b', '#1c1c38'], end: ['#ff2e93', '#15152b'], own: ['#1fb5cc', '#15152b'], line: '#5ef0ff' },
    { id: 'f-lava', name: 'Lava', price: 2000, turf: ['#4a1a14', '#561f17'], end: ['#ff7a1a', '#e5620c'], own: ['#1b1210', '#2a1a16'], line: '#ffc08a' },
    { id: 'f-gold', name: 'Gold Rush', price: 3000, turf: ['#85661a', '#927120'], end: ['#ecb92a', '#d9a71c'], own: ['#15161a', '#26282e'], line: '#fff3b8' },
  ];
  const SHOP = { kit: KITS, field: FIELDS };
  const owns = (r, item) => !item.price || r.owned.includes(item.id);

  // Goals pay out once each, and only Daily Drives count.
  // c.d is the finished drive, c.f its best moments, c.s the daily stats, c.t running totals.
  // A goal with `of` is a long haul: it's met when count(c) gets there, and the list shows progress.
  const won = d => d.over === 'td' || d.over === 'fg';
  const GOALS = [
    // one great drive
    { id: 'win', name: 'First win', how: 'Win a Daily Drive', pay: 50, met: c => c.s.wins >= 1 },
    { id: 'run', name: 'Ground and pound', how: 'Score a touchdown on a run', pay: 50, met: c => c.f.runTd },
    { id: 'big', name: 'Big play', how: 'Gain 30 yards on one play', pay: 50, met: c => c.f.long >= 30 },
    { id: 'quick', name: 'Blink and miss it', how: 'Win in 3 plays or fewer', pay: 50, met: c => won(c.d) && c.d.plays.length <= 3 },
    { id: 'yac', name: 'Can\'t catch me', how: 'Run 20 yards after a catch', pay: 75, met: c => c.f.yac >= 20 },
    { id: 'kick', name: 'Big leg', how: 'Make a field goal of 50 yards or more', pay: 75, met: c => c.f.kick >= 50 },
    { id: 'late', name: 'Ice in your veins', how: 'Win with 10 seconds or less left', pay: 75, met: c => won(c.d) && c.d.clock <= 10 },
    { id: 'far', name: 'The long way', how: 'Win from 75 yards or more away', pay: 75, met: c => won(c.d) && 100 - c.d.start >= 75 },
    { id: 'clean', name: 'Flawless', how: 'Win with no incompletions or sacks', pay: 75, met: c => won(c.d) && !c.d.plays.some(p => p.t === 'inc' || p.t === 'sack') },
    { id: 'bomb', name: 'House call', how: 'Gain 50 yards on one play', pay: 150, met: c => c.f.long >= 50 },
    // streaks
    { id: 's3', name: 'Warming up', how: 'Win 3 days in a row', pay: 100, of: 3, count: c => c.s.best, now: c => c.s.streak },
    { id: 's7', name: 'Perfect week', how: 'Win 7 days in a row', pay: 250, of: 7, count: c => c.s.best, now: c => c.s.streak },
    { id: 's14', name: 'Unstoppable', how: 'Win 14 days in a row', pay: 500, of: 14, count: c => c.s.best, now: c => c.s.streak },
    { id: 's30', name: 'Legend', how: 'Win 30 days in a row', pay: 1000, of: 30, count: c => c.s.best, now: c => c.s.streak },
    // the grind
    { id: 'w5', name: 'Getting the hang of it', how: 'Win 5 Daily Drives', pay: 100, of: 5, count: c => c.s.wins },
    { id: 'w10', name: 'Starter', how: 'Win 10 Daily Drives', pay: 150, of: 10, count: c => c.s.wins },
    { id: 'w25', name: 'All-star', how: 'Win 25 Daily Drives', pay: 300, of: 25, count: c => c.s.wins },
    { id: 'w50', name: 'Captain', how: 'Win 50 Daily Drives', pay: 500, of: 50, count: c => c.s.wins },
    { id: 'w100', name: 'Hall of Fame', how: 'Win 100 Daily Drives', pay: 1000, of: 100, count: c => c.s.wins },
    { id: 'p30', name: 'Season ticket', how: 'Play 30 Daily Drives', pay: 200, of: 30, count: c => c.s.played },
    { id: 'y500', name: 'Moving the chains', how: 'Gain 500 yards in all', pay: 150, of: 500, count: c => c.t.yards },
    { id: 'y2500', name: 'Road warrior', how: 'Gain 2,500 yards in all', pay: 400, of: 2500, count: c => c.t.yards },
    { id: 'fd50', name: 'Keep it going', how: 'Get 50 first downs', pay: 200, of: 50, count: c => c.t.firsts },
    { id: 'run5', name: 'Workhorse', how: 'Score 5 touchdowns on runs', pay: 200, of: 5, count: c => c.t.runTds },
    { id: 'fg5', name: 'Automatic', how: 'Win 5 Daily Drives with a field goal', pay: 200, of: 5, count: c => c.t.kicks },
  ];
  const met = (g, c) => g.of ? g.count(c) >= g.of : g.met(c);
  const context = (r, stats, d) => ({ d, t: r.totals, f: { long: 0, yac: 0, kick: 0, ...(d && d.best) }, s: stats || { played: 0, wins: 0, best: 0, streak: 0 } });
  // How far along a long-haul goal is, or null for the one-drive kind.
  const progress = (g, r, stats) => g.of ? Math.min(g.of, (g.now || g.count)(context(r, stats))) : null;
  const doneCount = r => GOALS.filter(g => r.goals.includes(g.id)).length;

  const fresh = r => ({ coins: 0, goals: [], owned: ['classic'], kit: 'classic', field: 'f-grass', ...r, totals: { yards: 0, firsts: 0, runTds: 0, kicks: 0, ...(r && r.totals) } });
  const streakBonus = n => n > 1 ? Math.min(PAY.streakMax, n * PAY.streakDay) : 0;

  // Pays for a finished drive, once. Returns what was earned, as [label, coins] lines.
  function settle(r, d, daily, stats) {
    if (d.paid) return d.paid;
    const c = context(r, stats, d), lines = [], win = won(d);
    if (!daily) { if (win) lines.push(['Practice win', PAY.practice]); }
    else {
      lines.push(win ? ['Win', PAY.win] : ['Drive played', PAY.play]);
      if (win && streakBonus(c.s.streak)) lines.push([c.s.streak + ' day streak', streakBonus(c.s.streak)]);
      r.totals.yards += Math.max(0, d.los - d.start);
      r.totals.firsts += d.plays.filter(p => p.t === 'first').length;
      if (c.f.runTd) r.totals.runTds++;
      if (d.over === 'fg') r.totals.kicks++;
      for (const g of GOALS) if (!r.goals.includes(g.id) && met(g, c)) { r.goals.push(g.id); lines.push([g.name, g.pay]); }
    }
    r.coins += lines.reduce((n, l) => n + l[1], 0);
    return d.paid = lines;
  }
  // Buys it if needed, then puts it on. kind is 'kit' or 'field'.
  function buy(r, kind, id) {
    const item = SHOP[kind].find(i => i.id === id);
    if (!item) return false;
    if (!owns(r, item)) { if (r.coins < item.price) return false; r.coins -= item.price; r.owned.push(id); }
    r[kind] = id;
    return true;
  }
  const api = { PAY, KITS, FIELDS, SHOP, owns, GOALS, progress, doneCount, fresh, settle, buy, streakBonus };
  if (typeof module !== 'undefined') module.exports = api; else root.Rewards = api;
})(typeof window !== 'undefined' ? window : globalThis);
