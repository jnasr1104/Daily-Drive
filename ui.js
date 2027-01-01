// Daily Drive: screen, controls and saving. The rules live in sim.js.
{
const S = window.Sim, A = window.Sound, R = window.Rewards, $ = id => document.getElementById(id);
const cv = $('field'), g = cv.getContext('2d'), sheet = $('sheet');
const PX = 5, MARGIN = 10, BW = S.WIDTH * PX + MARGIN * 2;   // low-res pixel buffer
const AIM_SLOW = 0.35, AIM_GAIN = 46;                         // slow motion while aiming; yards per 200px pull

// ---------- saving ----------
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('dd.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('dd.' + k, JSON.stringify(v)); } catch { /* play on without saving */ } },
};
const now = new Date();
const key = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
const dayNo = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(2027, 0, 1)) / 864e5) + 1;

const wallet = R.fresh(store.get('rewards'));
let drive, mode = 'daily', play = null, aim = null, cam = 0, last = 0, acc = 0, callTimer = 0, frame = 0, choosing = null;

function loadDaily() {
  const saved = store.get('drive');
  if (saved && saved.key === key) {
    drive = saved.drive;
    if (drive.pending) {            // closed the game mid-play: that down is used up
      S.applyPlay(drive, { type: drive.pending === 'kick' ? 'miss' : 'inc', y: drive.los, time: 5 });
      save(); if (drive.over) record();
    }
  } else drive = S.newDrive(S.mix(key, 77));
}
const didWin = () => drive.over === 'td' || drive.over === 'fg';
const save = () => { if (mode === 'daily') store.set('drive', { key, drive }); };
function record() {
  if (mode === 'daily') recordDaily();
  R.settle(wallet, drive, mode === 'daily', store.get('stats'));
  store.set('rewards', wallet); save();
}
function recordDaily() {
  const s = store.get('stats') || { played: 0, wins: 0, streak: 0, best: 0, day: 0 };
  if (s.day === dayNo) return;
  const won = didWin(), kept = s.day === dayNo - 1 ? s.streak : 0;
  s.streak = won ? kept + 1 : 0;
  s.played++; s.wins += won; s.best = Math.max(s.best, s.streak); s.day = dayNo;
  store.set('stats', s);
}

// ---------- words ----------
const ord = n => ['1st', '2nd', '3rd', '4th'][n - 1] || '4th';
const clock = t => { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const spot = y => y === 50 ? 'Midfield' : y < 50 ? 'Own ' + y : 'Opp ' + (100 - y);
const score = () => drive.deficit ? 'Down ' + drive.deficit : 'Tied';
function board() {
  const t = drive.clock - (play && play.phase !== 'done' ? play.t : 0);
  $('score').textContent = score();
  $('opp').textContent = 'vs ' + drive.opponent;
  $('clock').textContent = clock(t);
  $('clock').className = t <= 15 ? 'low' : '';
  $('tos').textContent = drive.timeouts + (drive.timeouts === 1 ? ' timeout' : ' timeouts');
  $('down').textContent = drive.over ? 'Final' : ord(drive.down) + ' & ' + (drive.first >= 100 ? 'Goal' : drive.first - drive.los);
  $('spot').textContent = drive.over === 'td' ? 'Touchdown' : drive.over === 'fg' ? 'Field goal' : spot(drive.los);
}
function call(text, sub, ms) {
  const c = $('call'); c.textContent = text || '';
  if (sub) { const e = document.createElement('small'); e.textContent = sub; c.append(e); }
  clearTimeout(callTimer);
  if (ms) callTimer = setTimeout(() => { c.textContent = ''; }, ms);
}
function show(html, handlers = {}) {
  sheet.innerHTML = html; sheet.scrollTop = 0; frameTeam();
  for (const [id, fn] of Object.entries(handlers)) if ($(id)) $(id).onclick = () => { if (!fn.cue) A.play('tap'); fn(); };
}

// ---------- screens ----------
// Buttons click by default. This gives one its own sound instead.
const cue = (fn, ...sound) => Object.assign(() => { A.play(...sound); fn(); }, { cue: true });
function setMenu(on) { $('game').classList.toggle('menu', on); }
// The menu button hides while a play is moving, since leaving then would waste the down.
function showMenuButton() {
  const resting = play ? ['set', 'aim'].includes(play.phase) : !!sheet.innerHTML;
  $('menu').hidden = !resting || $('game').classList.contains('menu');
}
function home() {
  setMenu(true); aim = null;
  mode = 'daily'; loadDaily(); play = null; choosing = null; call(''); board();
  lineup();
  const started = drive.plays.length > 0;
  const o = drive.over, done = o && (didWin() ? 'You won today. Come back tomorrow for a new drive.' : 'You came up short today. Come back tomorrow for a new drive.');
  const s = store.get('stats'), streak = s && s.day >= dayNo - 1 ? s.streak : 0;
  const pay = o ? '' : `<p class="clocknote">${streak ? `${streak} day streak. ` : ''}Win for ${R.PAY.win + R.streakBonus(streak + 1)} coins</p>`;
  show(`<p>${done || `<b>Today: ${score()}, ${clock(drive.clock)} left, ${100 - drive.los} yards to go.</b> ${GOALS()} Everyone gets the same drive, and you get one try.`}</p>${pay}
    <button class="main wide" id="go">${o ? "View today's results" : started ? "Resume today's drive" : "Start today's Daily Drive"}</button>
    <button class="wide" id="prac">Unlimited practice<small>New drive every time. Each win pays ${R.PAY.practice} coins.</small></button>
    <div class="row"><button id="kits">Uniforms<small>${coins(wallet.coins)}</small></button><button id="goals">Goals<small>${wallet.goals.length} of ${R.GOALS.length} done</small></button></div>`,
  { kits: uniforms, goals, go: o ? ending : cue(next, 'start'), prac: cue(practice, 'start') });
}
const coins = n => n === 1 ? '1 coin' : n.toLocaleString() + ' coins';
function uniforms() {
  play = null; setMenu(true);
  show(`<div class="top"><h2>Uniforms</h2><b>${coins(wallet.coins)}</b></div><div class="kits">` + R.KITS.map(k => {
    const own = wallet.owned.includes(k.id), on = wallet.kit === k.id, short = k.price - wallet.coins;
    return `<button id="kit-${k.id}" class="${on ? 'on' : ''}" ${!own && short > 0 ? 'disabled' : ''}><img src="${paint(k)[0].toDataURL()}" alt="">${k.name}<small>${on ? 'Wearing' : own ? 'Wear' : coins(k.price)}</small></button>`;
  }).join('') + '</div><button class="wide" id="back">Back</button>',
  { back: home, ...Object.fromEntries(R.KITS.map(k => ['kit-' + k.id, cue(() => {
    if (!R.buy(wallet, k.id)) return;
    store.set('rewards', wallet); dress(); const at = sheet.querySelector('.kits').scrollTop; uniforms(); sheet.querySelector('.kits').scrollTop = at;
  }, wallet.owned.includes(k.id) ? 'tap' : 'unlock')])) });
}
function goals() {
  show(`<div class="top"><h2>Goals</h2><b>${wallet.goals.length} of ${R.GOALS.length}</b></div><ul class="goals">` + R.GOALS.map(x => {
    const done = wallet.goals.includes(x.id);
    const n = x.id === 'prac' && !done ? ` (${wallet.practiceWins} so far)` : '';
    return `<li class="${done ? 'done' : ''}"><span><b>${x.name}</b>${x.how}${n}</span><em>${done ? 'Done' : '+' + x.pay}</em></li>`;
  }).join('') + '</ul><button class="wide" id="back">Back</button>', { back: home });
}
// What this drive paid, and how close the next uniform is.
function earned() {
  const lines = drive.paid;
  if (!lines || !lines.length) return '';
  const next = R.KITS.find(k => !wallet.owned.includes(k.id));
  return `<div class="earned"><b>+${coins(lines.reduce((n, l) => n + l[1], 0))}</b><span>${lines.map(l => `${l[0]} +${l[1]}`).join(', ')}</span>` +
    (next ? `<span>${next.price > wallet.coins ? `${coins(next.price - wallet.coins)} to go for the ${next.name} uniform` : `You can afford the ${next.name} uniform`}</span>` : '') + '</div>';
}
const GOALS = () => drive.deficit < 3 ? 'A field goal or a touchdown wins it.' : 'Only a touchdown wins it.';
function practice() { mode = 'practice'; drive = S.newDrive((Math.random() * 4294967296) >>> 0); next(); }
// Keep our team visible above whatever menu is open.
function frameTeam() { if (!play) cam = Math.min(drive.los, 96) - 9 - sheet.offsetHeight / (cv.clientWidth / BW) / PX; }
function lineup() { choosing = S.newPlay(drive, 'verts'); }

function art(id) {
  const run = S.RUNS[id];
  if (run) {
    const x = 50 + run.hole * 2.6, from = 50 - run.side * (run.fake ? -7 : 7);
    return `<svg viewBox="0 0 100 82" aria-hidden="true"><path d="M0 52H100" stroke="#fff" opacity=".4"/>` +
      [-2, -1, 0, 1, 2].map(i => `<path d="M${50 + i * 9 - 3} 55h6v6h-6z" fill="#f7f7f2"/>`).join('') +
      `<path d="M${from} 76${run.fake ? `L${50 - run.side * 9} 68` : ''}Q${x} 66 ${x} 46V16" fill="none" stroke="#ffd23f" stroke-width="3.5"/><path d="M${x - 7} 18L${x} 6L${x + 7} 18z" fill="#ffd23f"/></svg>`;
  }
  const col = ['#ffd23f', '#ff8a75', '#f7f7f2', '#9be7ff'];
  const X = x => x * 2.6 + 3, Y = y => 74 - y * 2.7;
  return `<svg viewBox="0 0 100 82" aria-hidden="true"><path d="M0 74H100" stroke="#fff" opacity=".4"/>` + S.PLAYS[id].at.map((x, i) => {
    const r = S.PLAYS[id].routes[i], side = x < 18 ? 1 : -1;
    const p = [[x, 0], ...r.pts.map(([a, b]) => [x + a * side, b])].map(([a, b]) => X(a).toFixed(1) + ' ' + Math.max(4, Y(b)).toFixed(1));
    const e = p[p.length - 1].split(' ');
    return `<path d="M${p.join('L')}" fill="none" stroke="${col[i]}" stroke-width="2.5"/>` +
      (r.sit ? `<path d="M${e[0] - 4} ${e[1]}h8" stroke="${col[i]}" stroke-width="3"/>` : `<circle cx="${e[0]}" cy="${e[1]}" r="3.2" fill="${col[i]}"/>`);
  }).join('') + '</svg>';
}
function next() {
  setMenu(false);
  play = null; call(''); board();
  if (drive.over) return ending();
  if (drive.running && S.outOfTime(drive)) { S.restart(drive); save(); record(); A.play('horn'); return ending(); }
  lineup();
  const T = S.TUNE, going = drive.running, off = S.canLineUp(drive) ? '' : 'disabled';
  // Picking a play while the clock is going costs the time it takes to line up.
  const choose = (fn, ...sound) => cue(() => { if (going) { S.restart(drive); save(); board(); } fn(); }, ...(going ? ['hurry'] : sound));
  const stop = how => cue(() => { S.restart(drive, how); save(); next(); }, how);
  const ids = S.offers(drive);
  show((going ? `<p class="clocknote">${off ? 'Not enough time to line up. Stop the clock.' : `Clock is running: next play costs ${T.runoff} sec`}</p>` : '') +
    '<div class="row">' + ids.map((id, i) => `<button class="play" id="p${i}" ${off}>${art(id)}${(S.RUNS[id] || S.PLAYS[id]).name}<small>${S.RUNS[id] ? 'Run' : S.PLAYS[id].kind + ' pass'}</small></button>`).join('') + '</div>' +
    (S.canKick(drive) ? `<div class="row"><button class="main" id="kick" ${off}>Kick a ${S.kickYards(drive)} yard field goal<small>Make it and you win</small></button></div>` : '') +
    (going ? `<div class="row"><button id="to" ${drive.timeouts ? '' : 'disabled'}>Timeout<small>${drive.timeouts ? drive.timeouts + ' left' : 'None left'}</small></button><button id="sp" ${S.canSpike(drive) ? '' : 'disabled'}>Spike it<small>${T.spike} sec and a down</small></button></div>` : ''),
    { ...Object.fromEntries(ids.map((id, i) => ['p' + i, choose(() => ready(id), 'pick', i)])), kick: choose(lineUpKick, 'pick', 2), to: stop('timeout'), sp: stop('spike') });
}
function ready(id) {
  choosing = null; play = S.newPlay(drive, id); aim = null;
  sheet.innerHTML = '';
  cam = play.qb.y - 9;
  const first = !store.get(play.rush ? 'taughtRun' : 'taught');
  if (drive.down === 4) A.play('fourth');
  call('Tap to snap', play.rush ? (first ? 'Then hold and slide to steer' : S.RUNS[id].name) : first ? 'Then pull back and let go to throw' : S.PLAYS[id].name);
}
function lineUpKick() {
  choosing = null; play = S.newKick(drive); aim = null;
  sheet.innerHTML = '';
  cam = Math.min(play.qb.y - 7, 119 - BH / PX);              // show the posts if they fit
  call('Tap to aim', play.yards + ' yard field goal');
}
const ICON = { td: '🏈', first: '🟩', gain: '🟨', inc: '⬜', spike: '🕐', sack: '🟥', int: '❌', fg: '🎯', miss: '❌' };
function shareText() {
  const n = drive.plays.length, yards = drive.los - drive.start;
  const kick = drive.plays[n - 1], line = drive.over === 'fg' ? `Won it with a ${kick.g} yard field goal, ${clock(drive.clock)} left`
    : drive.over === 'miss' ? `Missed a ${kick.g} yard field goal`
    : drive.over === 'td' ? `Touchdown in ${n} plays, ${clock(drive.clock)} left` : `Stopped after ${yards} yards`;
  return `Daily Drive #${dayNo}\n${line}\n${drive.plays.map(p => ICON[p.t]).join('')}`;
}
function ending() {
  setMenu(false);
  play = null; lineup(); board(); call('');
  const won = didWin(), kick = drive.plays[drive.plays.length - 1];
  A.play('tune', drive.plays, won);
  const daily = mode === 'daily';
  const why = { td: `You drove ${100 - drive.start} yards to beat ${drive.opponent} with ${clock(drive.clock)} left.`, int: 'Intercepted. They take a knee and it\'s over.', downs: 'Turnover on downs. You needed one more play.', clock: 'The clock ran out on you.',
    fg: `Your ${kick.g} yard field goal beats ${drive.opponent} with ${clock(drive.clock)} left.`, tie: 'Your field goal tied the game.', miss: `Your ${kick.g} yard field goal missed, and that was your last chance.` }[drive.over];
  const s = store.get('stats');
  show(`<h2>${drive.over === 'td' ? 'Touchdown, you win' : won ? 'It\'s good, you win' : 'Drive over'}</h2><p>${why}${won || drive.deficit ? '' : ` ${drive.opponent} wins it in overtime.`}</p><pre>${drive.plays.map(p => ICON[p.t]).join('')}</pre>${earned()}` +
    (daily && s ? `<div class="row stats"><div><b>${s.played}</b>played</div><div><b>${Math.round(s.wins / s.played * 100)}%</b>won</div><div><b>${s.streak}</b>streak</div><div><b>${s.best}</b>best</div></div>` : '') +
    `<div class="row">${daily ? '<button class="main" id="share">Copy result</button>' : ''}<button class="${daily ? '' : 'main'}" id="prac">${daily ? 'Practice' : 'New practice drive'}</button>${daily ? '' : '<button id="hm">Main menu</button>'}</div>` +
    '<div class="row"><button id="kits">Uniforms</button><button id="goals">Goals</button></div>' +
    (daily ? '<p class="note">A new drive arrives at midnight.</p>' : ''),
  { kits: () => { home(); uniforms(); }, goals: () => { home(); goals(); }, prac: cue(practice, 'start'), hm: home, share: cue(async () => {
    try { await navigator.clipboard.writeText(shareText()); $('share').textContent = 'Copied'; }
    catch { sheet.querySelector('pre').textContent = shareText(); $('share').textContent = 'Copy it above'; }
  }, 'copy') });
}
function playOver() {
  const r = play.result, from = drive.los, y = Math.round(r.y - from);
  // Remember the drive's best moments for the goals.
  const b = drive.best = drive.best || { long: 0, yac: 0, kick: 0 }, ran = r.type === 'run' || r.type === 'td';
  if (ran) b.long = Math.max(b.long, y);
  if (ran && play.caught !== undefined) b.yac = Math.max(b.yac, Math.round(r.y - play.caught));
  if (r.type === 'td' && play.rush) b.runTd = true;
  if (r.type === 'fg') b.kick = S.kickYards(drive);
  S.applyPlay(drive, r); save(); if (drive.over) record();
  if (!play.kick) store.set(play.rush ? 'taughtRun' : 'taught', 1);
  aim = null; board();
  const was = drive.plays[drive.plays.length - 1].t;
  A.play({ fg: 'good', miss: 'noGood', td: 'touchdown', int: 'intercept', sack: 'sack', inc: r.why === 'Broken up' ? 'swat' : 'drop', run: r.oob ? 'sideline' : 'tackle' }[r.type]);
  if (was === 'first') A.play('first', drive.los);
  if (drive.over === 'clock') A.play('horn');
  const text = { fg: 'It\'s good!', miss: 'No good', td: 'Touchdown!', int: 'Intercepted!', inc: 'Incomplete', sack: 'Sacked!', run: was === 'first' ? 'First down!' : y > 0 ? '+' + y + ' yards' : y ? y + ' yards' : 'No gain' }[r.type];
  call(text, r.why || (r.type === 'run' ? (was === 'first' ? '+' + y + ' yards' : '') + (r.oob ? ' Out of bounds, clock stops' : '') : r.type === 'sack' ? y + ' yards' : ''));
  setTimeout(next, r.type === 'td' || play.kick ? 2000 : 1300);
}

// ---------- controls ----------
const pos = e => ({ x: e.clientX, y: e.clientY });
cv.addEventListener('pointerdown', e => {
  if (!play || aim) return;
  if (play.kick) {
    if (play.phase === 'aim') { drive.pending = 'kick'; save(); A.play('tap'); S.tapKick(play); call('Tap to kick', 'Stop the bar past the white line'); }
    else if (play.phase === 'power') { S.tapKick(play); A.play('kick'); call(''); }
    return;
  }
  if (play.phase === 'set') {
    S.snap(play); drive.pending = true; save(); call(''); A.play('snap');
    if (!play.rush) return;                       // on a run, the tap that snaps can also steer
  }
  if (play.phase === 'live' || play.phase === 'run' || play.phase === 'air') {
    aim = { id: e.pointerId, a: pos(e), b: pos(e) };
    try { cv.setPointerCapture(e.pointerId); } catch { /* fine without */ }
  }
});
cv.addEventListener('pointermove', e => {
  if (!aim || e.pointerId !== aim.id) return;
  aim.b = pos(e);
});
cv.addEventListener('pointerup', e => {
  if (!aim || e.pointerId !== aim.id) return;
  aim.b = pos(e);
  if (play) play.steer = null;                     // let go: run straight ahead
  const t = target();
  if (t && play && play.phase === 'live') { S.throwTo(play, t.x, t.y); A.play('throw', play.ball.dur); }
  aim = null;
});
cv.addEventListener('pointercancel', () => { aim = null; if (play) play.steer = null; });
// Whoever is running with the ball heads for the spot above your finger: the back on a run, or a receiver after the catch.
const carrying = () => play && !play.kick && (play.rush ? ['live', 'run'].includes(play.phase) : play.phase === 'run');
function steerTo(p) {
  const r = cv.getBoundingClientRect();
  play.steer = ((p.x - r.left) / r.width * BW - MARGIN) / PX;
}
// Arrow keys steer too.
for (const type of ['keydown', 'keyup']) addEventListener(type, e => {
  const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (dir && carrying()) { play.steer = type === 'keydown' ? 18 + dir * 30 : null; e.preventDefault(); }
});
function target() {
  if (!aim || !play || play.rush || play.phase !== 'live') return null;
  const dx = aim.a.x - aim.b.x, dy = aim.b.y - aim.a.y, d = Math.hypot(dx, dy);
  if (d < 14) return null;                       // tiny pull: cancel
  const yd = Math.min(S.TUNE.maxThrow, d / 200 * AIM_GAIN);
  return { x: play.qb.x + dx / d * yd, y: play.qb.y + dy / d * yd };
}

// ---------- sound ----------
for (const type of ['pointerdown', 'pointerup', 'keydown', 'click']) addEventListener(type, () => A.unlock(), true);
document.addEventListener('visibilitychange', () => A.pause(document.hidden));
let muted = !!store.get('muted');
function showSound() {
  A.mute(muted);
  $('sound').setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off');
  $('sound').innerHTML = `<svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true"><path d="M1 4h2v4H1zM3 3h1v6H3zM4 2h1v8H4zM5 1h1v10H5z${muted ? 'M7 4h1v1H7zM8 5h1v1H8zM9 6h1v1H9zM10 7h1v1h-1zM10 4h1v1h-1zM9 5h1v1H9zM8 6h1v1H8zM7 7h1v1H7z' : 'M7 4h1v4H7zM9 3h1v6H9z'}"/></svg>`;
}
$('menu').onclick = () => { A.play('tap'); home(); };
$('sound').onclick = () => { muted = !muted; store.set('muted', muted); showSound(); A.unlock(); A.play('sound'); };
showSound();

// Sounds that follow the play from frame to frame.
let heard = { phase: '', notch: 0, second: 0 };
function listen() {
  const p = play, t = target(), notch = t ? Math.floor(S.dist(t, p.qb) / 4) : 0;
  if (notch && notch !== heard.notch) A.play('aim', notch);
  if (p && p.runner && heard.phase === 'air' && p.phase !== 'air') A.play('catch', p.runner.y);
  if (p && p.rush && heard.phase === 'live' && p.phase === 'run') A.play('handoff');
  const moving = p && !['set', 'aim', 'power', 'done'].includes(p.phase), second = moving ? Math.ceil(drive.clock - p.t) : 0;
  if (second > 0 && second <= 15 && second !== heard.second) A.play('tick', second);
  heard = { phase: p ? p.phase : '', notch, second };
}

// ---------- drawing ----------
let BH = 300;
function resize() {
  const r = cv.getBoundingClientRect(); if (!r.width) return;
  BH = Math.round(BW * r.height / r.width); cv.width = BW; cv.height = BH; if (drive) frameTeam();
}
const sizer = new ResizeObserver(resize); sizer.observe(cv);
const sx = x => Math.round(MARGIN + x * PX), sy = y => Math.round(BH - (y - cam) * PX);
const rect = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

const BODY = ['..HHSHH..', '.HHHSHHH.', '.HHHSHHH.', '..HHHHH..', '.JJJJJJJ.', 'KJJWWWJJK', 'KJJJWJJJK', '..JJJJJ..', '..PPPPP..'];
const LEGS = [['..PP.PP..', '..PP.PP..', '..BB.BB..'], ['..PP.PP..', '.PP..BB..', '.BB......'], ['..PP.PP..', '..BB..PP.', '......BB.']];
const THEM = { H: '#16203a', S: '#ffffff', J: '#2257c9', W: '#ffffff', K: '#7c4a30', P: '#d8d3e6' };
const paint = kit => LEGS.map(l => {
  const c = document.createElement('canvas'), col = { K: '#a86a45', B: '#101114', ...kit }; c.width = 9; c.height = 12;
  const q = c.getContext('2d');
  [...BODY, ...l].forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') { q.fillStyle = col[ch]; q.fillRect(x, y, 1, 1); } }));
  return c;
});
const sprites = { them: paint(THEM) };
function dress() { sprites.us = paint(R.KITS.find(k => k.id === wallet.kit) || R.KITS[0]); }
dress();
const FONT = { 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7] };
function num(n, x, y) {
  [...String(n)].forEach((c, k) => FONT[c].forEach((bits, r) => { for (let b = 0; b < 3; b++) if (bits & (4 >> b)) rect('rgba(255,255,255,.55)', x + k * 8 + b * 2, y + r * 2, 2, 2); }));
}
const crowd = Array.from({ length: 900 }, (_, i) => { const r = S.rng(i + 5); return [Math.floor(r() * BW), Math.floor(r() * 110), ['#e02d27', '#f7f7f2', '#ffd23f', '#2257c9', '#a86a45', '#9be7ff'][Math.floor(r() * 6)], r()]; });

function field() {
  rect('#2a6d35', 0, 0, BW, BH);
  const L = sx(0), W = S.WIDTH * PX;
  for (let y = -15; y < 100; y += 5) rect((y / 5) & 1 ? '#348541' : '#2f7a3b', L, sy(y + 5), W, 25);
  for (let y = 0; y <= 100; y += 5) rect('rgba(255,255,255,.5)', L, sy(y), W, 1);
  for (let y = 1; y < 100; y++) if (y % 5) { rect('rgba(255,255,255,.4)', sx(12), sy(y), 2, 1); rect('rgba(255,255,255,.4)', sx(24), sy(y), 2, 1); }
  for (let y = 10; y < 100; y += 10) { const n = y > 50 ? 100 - y : y; num(n, sx(1.2), sy(y) - 5); num(n, sx(32), sy(y) - 5); }
  for (const [y, c, c2] of [[100, '#e02d27', '#c92520'], [-10, '#2257c9', '#1b48ab']]) {
    rect(c, L, sy(y + 10), W, 50);
    for (let a = 0; a < 18; a++) for (let b = 0; b < 5; b++) if ((a + b) & 1) rect(c2, L + a * 10, sy(y + 10) + b * 10, 10, 10);
  }
  rect('#f7f7f2', L - 2, sy(110), 2, 600); rect('#f7f7f2', L + W, sy(110), 2, 600);
  rect('#f7f7f2', L, sy(100) - 1, W, 2); rect('#f7f7f2', L - 2, sy(110) - 2, W + 4, 2);
  const top = sy(112);
  if (top > 0) {
    rect('#101114', 0, top - 400, BW, 400);
    const jump = drive && didWin();
    for (const [x, y, c, p] of crowd) rect(c, x, top - 6 - y - (jump && Math.sin(frame / 6 + p * 9) > 0 ? 2 : 0), 3, 3);
    rect('#16203a', 0, top - 4, BW, 4);
  }
  rect('#ffd23f', sx(18) - 1, sy(110) - 8, 2, 10); rect('#ffd23f', sx(18) - 16, sy(110) - 9, 32, 2);
  rect('#ffd23f', sx(18) - 16, sy(110) - 30, 2, 22); rect('#ffd23f', sx(18) + 14, sy(110) - 30, 2, 22);
}
function man(p, team, moving, i) {
  const f = moving ? 1 + (Math.floor(frame / 7 + i) & 1) : 0;
  const x = sx(p.x), y = sy(p.y);
  rect('rgba(20,10,20,.3)', x - 4, y - 1, 9, 2);
  g.drawImage(sprites[team][f], x - 4, y - 11);
}
function pigskin(x, y) { rect('#101114', x - 3, y - 2, 6, 4); rect('#8a4b22', x - 2, y - 2, 5, 3); rect('#f7f7f2', x - 1, y - 2, 2, 1); }
function ring(x, y, c) { g.strokeStyle = c; g.lineWidth = 1; g.beginPath(); g.ellipse(sx(x) + .5, sy(y) + .5, 9, 6, 0, 0, 7); g.stroke(); rect(c, sx(x), sy(y), 1, 1); }

function draw() {
  field();
  const s = play || choosing;
  if (!s) return;
  if (!drive.over || play) {
    rect('#9be7ff', sx(0), sy(s.los), S.WIDTH * PX, 1);
    if (drive.first < 100) rect('#ffd23f', sx(0), sy(drive.first), S.WIDTH * PX, 1);
  }
  if (play && s.rush && s.phase === 'set') {
    for (let y = s.rb.y; y < s.los + 12; y += 1) {
      const k = Math.min(1, (y - s.rb.y) / 7);
      rect('#ffd23f', sx(s.rb.x + (s.hole - s.rb.x) * k), sy(y), 2, 2);
    }
  } else if (play && s.phase === 'set') {
    const cols = ['#ffd23f', '#ffb3a6', '#f7f7f2', '#9be7ff'];
    s.wr.forEach((w, i) => {
      let a = { x: w.x, y: w.y }, left = 32;
      for (const b of w.path) {
        const d = S.dist(a, b); if (!d) continue;
        for (let k = 0; k < d && left > 0; k += 0.8, left -= 0.8) rect(cols[i], sx(a.x + (b.x - a.x) * k / d), sy(a.y + (b.y - a.y) * k / d), 2, 2);
        a = b;
      }
    });
  }
  const live = !['set', 'aim', 'power', 'done'].includes(s.phase);
  const all = [
    ...s.ol.map((p, i) => [p, 'us', live && s.t < 3, i]), [s.qb, 'us', false, 0],
    ...(s.rb ? [[s.rb, 'us', live && !s.kick, 1]] : []),
    ...s.wr.map((p, i) => [p, 'us', live && (s.rush || p === s.runner || (s.phase !== 'run' && !!p.path[p.leg])), i]),
    ...s.df.map((p, i) => [p, 'them', live, i]),
  ].sort((a, b) => b[0].y - a[0].y);
  for (const a of all) man(...a);
  if (s.kick) return drawKick(s);
  const t = target();
  if (t) {
    const d = S.dist(t, s.qb), h = (d / S.TUNE.ballSpeed) ** 2 * 2.6 + 1;
    for (let k = 1; k < 16; k++) { const u = k / 16; rect('#f7f7f2', sx(s.qb.x + (t.x - s.qb.x) * u), sy(s.qb.y + (t.y - s.qb.y) * u + Math.sin(u * Math.PI) * h), 2, 2); }
    ring(t.x, t.y, '#ffd23f');
  }
  if (s.ball && s.phase === 'air') {
    ring(s.ball.to.x, s.ball.to.y, '#ffd23f');
    rect('rgba(20,10,20,.4)', sx(s.ball.x) - 2, sy(s.ball.y), 4, 2);
    pigskin(sx(s.ball.x), sy(s.ball.y + s.ball.h));
  } else if (s.runner) pigskin(sx(s.runner.x) + 4, sy(s.runner.y) - 5);
  else if (s.phase === 'set') pigskin(sx(18), sy(s.los));
  else if (s.phase === 'live') pigskin(sx(s.qb.x) + 4, sy(s.qb.y) - 6);
}

function drawKick(s) {
  const x0 = 18, y0 = s.los - 7;
  if (s.phase === 'aim' || s.phase === 'power') {
    const a = Math.tan(s.angle * Math.PI / 180);
    for (let k = 2; k < s.yards; k += 2) rect(Math.abs(a * s.yards) < 3 ? '#ffd23f' : '#f7f7f2', sx(x0 + a * k), sy(y0 + k), 2, 2);
  }
  if (s.phase === 'power') {
    const x = sx(18) - 50, y = sy(s.qb.y) + 8, ok = s.power >= S.needPower(s);
    rect('#101114', x - 2, y - 2, 104, 12); rect(ok ? '#ffd23f' : '#e02d27', x, y, Math.round(s.power * 100), 8);
    rect('#f7f7f2', x + Math.round(S.needPower(s) * 100), y - 4, 2, 16);
  }
  if (!s.ball) return pigskin(sx(x0), sy(y0));
  rect('rgba(20,10,20,.4)', sx(s.ball.x) - 2, sy(s.ball.y), 4, 2);
  pigskin(sx(s.ball.x), sy(s.ball.y + s.ball.h));
}

function tick(ms) {
  const dt = Math.min(0.05, (ms - last) / 1000); last = ms; frame++;
  if (play && play.phase !== 'done') {
    if (aim && carrying()) steerTo(aim.b);
    acc += dt * (target() ? AIM_SLOW : 1);
    while (acc >= S.STEP && play.phase !== 'done') { S.step(play); acc -= S.STEP; }
    listen();
    board();
    if (play.phase === 'run' && !play.rush && !play.told) { play.told = 1; if (!store.get('taughtCatch')) { store.set('taughtCatch', 1); call('', 'Hold and slide to steer', 1500); } }
    if (play.phase === 'done') playOver();
  }
  if (!play) listen();
  if (play && play.kick) {
    const want = Math.max(cam, play.ball ? play.ball.y - BH / PX * 0.55 : cam);
    cam += (Math.min(want, 119 - BH / PX) - cam) * (play.ball ? Math.min(1, dt * 7) : 0);
  } else if (play) {
    const focus = play.phase === 'air' || play.runner ? play.ball.y : 0;
    const want = Math.max(play.qb.y - 9, focus - BH / PX * 0.5);
    cam += (want - cam) * Math.min(1, dt * 7);
  }
  showMenuButton();
  draw();
  requestAnimationFrame(tick);
}
resize(); home(); requestAnimationFrame(tick);
}
