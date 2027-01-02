// Daily Drive: screen, controls and saving. The rules live in sim.js.
{
const M = window.Menu, S = window.Sim, A = window.Sound, R = window.Rewards, $ = id => document.getElementById(id);
if (navigator.standalone) document.documentElement.classList.add('app');      // opened from an iPhone home screen
const cv = $('field'), g = cv.getContext('2d'), sheet = $('sheet');
const PX = 5, MARGIN = 10, BW = S.WIDTH * PX + MARGIN * 2;   // low-res pixel buffer
const AIM_GAIN = 46;                                          // yards per 200px pull

// ---------- saving ----------
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('dd.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('dd.' + k, JSON.stringify(v)); } catch { /* play on without saving */ } },
};
// Today's drive. Checked each time the menu opens, since phones keep a page open for days.
let key, dayNo;
function today() {
  const n = new Date(), k = n.getFullYear() * 10000 + (n.getMonth() + 1) * 100 + n.getDate();
  key = k;
  dayNo = Math.round((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.UTC(2027, 0, 1)) / 864e5) + 1;
}
function newDay() { if (!document.hidden && $('go') && $('game').classList.contains('menu')) { const was = key; today(); if (key !== was) home(); } }
setInterval(newDay, 20000);
document.addEventListener('visibilitychange', newDay);

const wallet = R.fresh(store.get('rewards'));
// Another tab may have earned or spent coins since this one opened.
function syncWallet() { const saved = store.get('rewards'); if (saved) Object.assign(wallet, R.fresh(saved)); }
let drive, mode = 'daily', play = null, aim = null, cam = 0, last = 0, acc = 0, callTimer = 0, choosing = null;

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
  syncWallet();
  if (mode === 'daily' && !recordDaily()) drive.paid = drive.paid || [];      // already finished in another tab: no second payday
  R.settle(wallet, drive, mode === 'daily', store.get('stats'));
  store.set('rewards', wallet); save();
}
function recordDaily() {                                    // false if today is already on the books
  const s = store.get('stats') || { played: 0, wins: 0, streak: 0, best: 0, day: 0 };
  if (s.day === dayNo) return false;
  const won = didWin(), kept = s.day === dayNo - 1 ? s.streak : 0;
  s.streak = won ? kept + 1 : 0;
  s.played++; s.wins += won; s.best = Math.max(s.best, s.streak); s.day = dayNo;
  store.set('stats', s);
  return true;
}

// ---------- words ----------
const ord = n => ['1st', '2nd', '3rd', '4th'][n - 1] || '4th';
const clock = t => { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const spot = y => y === 50 ? 'Midfield' : y < 50 ? 'Own ' + y : 'Opp ' + (100 - y);
const score = () => drive.deficit ? 'Down ' + drive.deficit : 'Tied';
function board() {
  const t = drive.clock - (play && play.phase !== 'done' ? play.t : 0);
  $('score').textContent = drive.over ? (didWin() ? 'Won' : drive.over === 'tie' ? 'Tied' : 'Lost') : score();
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
// stadium: show the dancing stadium behind the menu. The shop shows the real field instead, to preview colors.
function setMenu(on, stadium = on) { $('game').classList.toggle('menu', on); $('game').classList.toggle('stadium', stadium); atHome(false); A.music(on); }
const atHome = on => { $('game').classList.toggle('home', on); fitSign(); };
// The title sign is two big lines, or one small line on short screens. Goals and Info need the room, so it's small there too unless the screen is very tall.
function fitSign() {
  const game = $('game'), w = game.clientWidth, h = game.clientHeight, narrow = w <= 480;
  game.style.setProperty('--w', w + 'px');
  game.classList.toggle('narrow', narrow);
  game.classList.toggle('small', h <= (!game.classList.contains('home') ? 960 : narrow ? 780 : 720));
}
// The menu button hides while a play is moving, since leaving then would waste the down,
// and while the clock is running, so the menu can't be used as a free timeout.
function showMenuButton() {
  const resting = play ? ['set', 'aim'].includes(play.phase) : !!sheet.innerHTML;
  $('menu').hidden = !resting || (drive.running && !drive.over) || $('game').classList.contains('menu');
}
function home() {
  dress(); viewEnd = false;
  setMenu(true); aim = null;
  mode = 'daily'; today(); syncWallet(); loadDaily(); play = null; choosing = null; call(''); board();
  lineup();
  const started = drive.plays.length > 0;
  const o = drive.over, done = o && (didWin() ? 'You won today. Come back tomorrow for a new drive.' : 'You came up short today. Come back tomorrow for a new drive.');
  const s = store.get('stats'), streak = s && s.day >= dayNo - 1 ? s.streak : 0;
  const pay = o ? '' : `<p class="clocknote">${streak ? `${streak} day streak. ` : ''}Win for ${R.PAY.win + R.streakBonus(streak + 1)} coins</p>`;
  atHome(true);
  show(`<div class="today">${done ? `<p>${done}</p>` : `<div class="row"><div><b>${score()}</b>vs ${drive.opponent}</div><div><b>${clock(drive.clock)}</b>left</div><div><b>${100 - drive.los}</b>${drive.los === 99 ? 'yard' : 'yards'} to go</div></div><p class="how">${GOALS()} Everyone gets the same drive, and you get one try.</p>`}${pay}</div>
    <button class="main wide" id="go">${o ? "View today's results" : started ? "Resume today's drive" : "Start today's Daily Drive"}</button>
    <button class="wide" id="prac">Unlimited practice<small>New drive every time. Each win pays ${R.PAY.practice} coins.</small></button>
    <div class="row"><button id="shop">Shop<small>${coins(wallet.coins)}</small></button><button id="goals">Goals<small>${R.doneCount(wallet)} of ${R.GOALS.length} done</small></button></div>`,
  { shop: () => shop('kit'), goals, go: o ? ending : cue(next, 'start'), prac: cue(practice, 'start') });
}
const coins = n => n === 1 ? '1 coin' : n.toLocaleString() + ' coins';
// Tapping something you don't own shows it on the field first. Nothing is spent until you confirm.
const TABS = { kit: ['Uniforms', 'uniform', k => portrait(k)], field: ['Fields', 'field', f => swatch(f)] };
function shop(kind, pick) {
  const old = sheet.querySelector('.items'), at = old && old.dataset.kind === kind ? old.scrollTop : 0;
  play = null; setMenu(true, false); dress({ [kind]: pick }); viewEnd = kind === 'field';
  const [, word, picture] = TABS[kind], items = R.SHOP[kind];
  show(`<div class="top"><h2>Shop</h2><b>${coins(wallet.coins)}</b></div><div class="row tabs">` +
    Object.keys(TABS).map(k => `<button id="tab-${k}" aria-pressed="${k === kind}">${TABS[k][0]}</button>`).join('') + `</div><div class="items" data-kind="${kind}">` + items.map(i => {
    const own = R.owns(wallet, i), using = wallet[kind] === i.id, on = pick ? pick === i : using;
    return `<button id="item-${i.id}" class="${on ? 'on' : ''}" ${!own && i.price > wallet.coins ? 'disabled' : ''}><img src="${picture(i)}" alt="">${i.name}<small>${using ? 'Using' : own ? 'Use' : coins(i.price)}</small></button>`;
  }).join('') + '</div>' + (pick
    ? `<p class="confirm"><b>Buy the ${pick.name} ${word} for ${coins(pick.price)}?</b> You'll have ${coins(wallet.coins - pick.price)} left.</p><div class="row"><button id="cancel">Cancel</button><button class="main" id="buy">Buy ${word}</button></div>`
    : '<button class="wide" id="back">Back</button>'),
  { back: home, cancel: () => shop(kind), buy: cue(() => use(kind, pick), 'unlock'), ...Object.fromEntries(Object.keys(TABS).map(k => ['tab-' + k, () => shop(k)])),
    ...Object.fromEntries(items.map(i => ['item-' + i.id, () => R.owns(wallet, i) ? use(kind, i) : shop(kind, i)])) });
  sheet.querySelector('.items').scrollTop = at;
}
function use(kind, item) { syncWallet(); if (R.buy(wallet, kind, item.id)) store.set('rewards', wallet); shop(kind); }
function goals() {
  const s = store.get('stats');
  atHome(false);
  show(`<div class="top"><h2>Goals</h2><b>${R.doneCount(wallet)} of ${R.GOALS.length}</b></div><p class="note">Only Daily Drives count toward goals.</p><ul class="goals">` + R.GOALS.map(x => {
    const done = wallet.goals.includes(x.id);
    const at = done ? null : R.progress(x, wallet, s && { ...s, streak: s.day >= dayNo - 1 ? s.streak : 0 });
    const n = at === null ? '' : `<i style="--at:${at / x.of * 100}%"></i>${at.toLocaleString()} of ${x.of.toLocaleString()}`;
    return `<li class="${done ? 'done' : ''}"><span><b>${x.name}</b>${x.how}${n}</span><em>${done ? 'Done' : '+' + x.pay}</em></li>`;
  }).join('') + '</ul><button class="wide" id="back">Back</button>', { back: home });
}
// The i button: volume and credits on one tab, how to play on the other.
const CREDITS = [['Jason', 'Owner, lead creator &amp; dev'], ['Joseph', 'Creator &amp; dev']];
// Keep these in step with the rules in sim.js and the pay in rewards.js.
const GUIDE = [
  ['Winning', 'Score before the clock hits zero. You get 4 downs to gain 10 yards, then 4 more each time you make it. An interception ends the drive.'],
  ['Passing', 'Tap to snap, pull back, and let go to throw. Pull farther to throw farther, and lead your receiver.'],
  ['Running', 'Hold and slide left or right to steer your runner, or a receiver after a catch. Arrow keys work too.'],
  ['Kicking', 'If a field goal is enough to win, you can kick once you pass midfield. Tap to aim, then tap when the bar is past the white line. Aim into the wind.'],
  ['The clock', 'It keeps running after a tackle. Incomplete passes and running out of bounds stop it. So do timeouts, and spiking the ball, which costs a down.'],
  ['Daily Drive', 'Everyone gets the same drive each day, and you get one try. Practice as much as you like.'],
  ['Coins', 'Earn them from drives, win streaks and goals. Spend them in the shop on uniforms and fields, which only change how the game looks.'],
];
function info(tab = 'settings') {
  dress(); viewEnd = false; play = null; setMenu(true);
  const version = document.documentElement.dataset.version;    // put there by tools/preview/build.js when the game is published
  const slider = (kind, name) => `<label class="slider"><span>${name}</span><output id="${kind}-at"></output><input type="range" id="${kind}" min="0" max="100" step="5"></label>`;
  const top = `<div class="top"><h2>Info</h2><b>${version ? `Version ${version}` : 'Test copy'}</b></div><div class="row tabs">` +
    [['settings', 'Settings'], ['guide', 'How to play']].map(([id, name]) => `<button id="tab-${id}" aria-pressed="${id === tab}">${name}</button>`).join('') + '</div>';
  const go = { back: home, 'tab-settings': () => info(), 'tab-guide': () => info('guide') };
  if (tab === 'guide') return show(`${top}<ul class="goals guide">${GUIDE.map(([what, how]) => `<li><span><b>${what}</b>${how}</span></li>`).join('')}</ul><button class="wide" id="back">Back</button>`, go);
  show(`${top}${slider('music', 'Music')}${slider('fx', 'Sound effects')}
    <h3>Credits</h3><dl class="credits">${CREDITS.map(([who, what]) => `<div><dt>${who}</dt><dd>${what}</dd></div>`).join('')}</dl>
    <button class="wide" id="back">Back</button>`, go);
  for (const kind of ['music', 'fx']) {
    const bar = $(kind), label = () => { bar.style.setProperty('--at', bar.value + '%'); $(kind + '-at').textContent = bar.value === '0' ? 'Off' : bar.value + '%'; };
    bar.value = Math.round(volume[kind] * 100); label();
    bar.oninput = () => { volume[kind] = bar.value / 100; A.volume(kind, volume[kind]); label(); if (muted) setMuted(false); };
    bar.onchange = () => { store.set('volume', volume); if (kind === 'fx') A.play('pick', 1); };          // let go to hear how loud it is
  }
}
// What this drive paid, and how close the next thing in the shop is.
function earned() {
  const lines = drive.paid;
  if (!lines || !lines.length) return '';
  const next = Object.keys(TABS).flatMap(kind => R.SHOP[kind].filter(i => !R.owns(wallet, i)).map(i => ({ ...i, name: `${i.name} ${TABS[kind][1]}` }))).sort((a, b) => a.price - b.price)[0];
  return `<div class="earned"><b>+${coins(lines.reduce((n, l) => n + l[1], 0))}</b><span>${lines.map(l => `${l[0]} +${l[1]}`).join(', ')}</span>` +
    (next ? `<span>${next.price > wallet.coins ? `${coins(next.price - wallet.coins)} to go for the ${next.name}` : `You can afford the ${next.name}`}</span>` : '') + '</div>';
}
const GOALS = () => drive.deficit < 3 ? 'A field goal or a touchdown wins it.' : 'Only a touchdown wins it.';
function practice() { mode = 'practice'; drive = S.newDrive((Math.random() * 4294967296) >>> 0); next(); }
// Keep our team visible above whatever menu is open.
let viewEnd = false;                                         // the shop's fields tab looks at the end zone instead
// Yards of field shown below the quarterback. Tall screens show more, which leaves room for your thumb to pull back.
// The longest throw always stays on screen above him.
const thumbRoom = () => Math.max(9, Math.min(24, BH / PX - S.TUNE.maxThrow - 1));
function frameTeam() { if (!play) cam = (viewEnd ? 105 : Math.min(drive.los, 96)) - 9 - sheet.offsetHeight / (cv.clientWidth / BW) / PX; }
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
  lineup();
  const going = drive.running, wind = S.windFor(drive), stop = how => cue(() => { S.stopClock(drive, how); save(); next(); }, how);
  const ids = S.offers(drive);
  show((going ? `<p class="clocknote" id="note">${clockNote()}</p>` : '') +
    '<div class="row">' + ids.map((id, i) => `<button class="play" id="p${i}">${art(id)}${(S.RUNS[id] || S.PLAYS[id]).name}<small>${S.RUNS[id] ? 'Run' : S.PLAYS[id].kind + ' pass'}</small></button>`).join('') + '</div>' +
    (S.canKick(drive) ? `<div class="row"><button class="main" id="kick">Kick a ${S.kickYards(drive)} yard field goal<small>Make it and you win. ${wind.mph ? `Wind ${wind.mph} mph ${arrow(wind)}` : 'No wind'}</small></button></div>` : '') +
    (going ? `<div class="row"><button id="to" ${drive.timeouts ? '' : 'disabled'}>Timeout<small>${drive.timeouts ? drive.timeouts + ' left' : 'None left'}</small></button><button id="sp" ${S.canSpike(drive) ? '' : 'disabled'}>Spike it<small>Costs a down</small></button></div>` : ''),
    { ...Object.fromEntries(ids.map((id, i) => ['p' + i, cue(() => lineUp(() => ready(id)), 'pick', i)])), kick: cue(() => lineUp(lineUpKick), 'pick', 2), to: stop('timeout'), sp: stop('spike') });
}
const clockNote = () => {
  const n = Math.ceil(S.freeTime(drive, S.TUNE.lineUp));
  return n ? `Clock is running. Lining up takes ${n} ${n === 1 ? 'second' : 'seconds'}` : 'Clock is running. Lining up is free now, so hurry!';
};
function timeUp() { save(); record(); board(); A.play('horn'); }
// Picking a play while the clock is running takes time off it, as the team gets set.
function lineUp(then) {
  if (drive.running && S.freeTime(drive, S.TUNE.lineUp)) {
    S.drain(drive, S.TUNE.lineUp); save(); $('clock').animate([{ color: '#ff6b5e', transform: 'scale(1.35)' }, { transform: 'scale(1)' }], 500);
  }
  then(); board();
}
// The clock between plays, in real time. It waits while you're on the main menu or away from the page.
function runClock(dt) {
  if (!drive.running || drive.over || $('game').classList.contains('menu') || (play && !['set', 'aim', 'done'].includes(play.phase))) return;
  const was = Math.ceil(drive.clock), out = play && play.phase === 'done' ? S.drain(drive, dt) : S.tick(drive, dt);
  if (Math.ceil(drive.clock) !== was) { save(); board(); if ($('sp')) { $('sp').disabled = !S.canSpike(drive); $('note').textContent = clockNote(); } }
  if (!out) return;
  timeUp(); next();
}
function ready(id) {
  choosing = null; play = S.newPlay(drive, id); aim = null;
  play.name = (S.RUNS[id] || S.PLAYS[id]).name;
  sheet.innerHTML = '';
  cam = play.qb.y - thumbRoom();
  const first = !store.get(play.rush ? 'taughtRun' : 'taught');
  if (drive.down === 4) A.play('fourth');
  call('Tap to snap', play.rush ? (first ? 'Then hold and slide to steer' : S.RUNS[id].name) : first ? 'Then pull back and let go to throw' : S.PLAYS[id].name);
}
// The arrow points the way the wind is blowing: up is toward the posts.
const BLOWS = ['toward the posts', 'toward the posts and right', 'right', 'back at you and right', 'back at you', 'back at you and left', 'left', 'toward the posts and left'];
const arrow = w => `<svg class="arrow" style="--dir:${w.dir}" viewBox="0 0 12 12" shape-rendering="crispEdges" role="img" aria-label="blowing ${BLOWS[w.dir]}"><path d="M5 1h2v1h1v1h1v1h1v2H9V5H8V4H7v7H5V4H4v1H3v1H2V4h1V3h1V2h1z"/></svg>`;
function lineUpKick() {
  choosing = null; play = S.newKick(drive); aim = null;
  sheet.innerHTML = '';
  cam = Math.min(play.qb.y - 7, 119 - BH / PX);              // show the posts if they fit
  $('wind').innerHTML = play.wind.mph ? `Wind${arrow(play.wind)}${play.wind.mph} mph` : 'No wind';
  call('Tap to aim', `${play.yards} yard field goal${Math.abs(S.drift(play, play.yards)) >= 1 ? '. Aim into the wind' : ''}`);
}
const yards = n => n ? `${n > 0 ? '+' : ''}${n} ${Math.abs(n) === 1 ? 'yard' : 'yards'}` : 'No gain';
// One play in plain words, and whether it helped.
function describe(p) {
  return { td: ['Touchdown', 'good'], first: [`${yards(p.g)}, first down`, 'good'], gain: [yards(p.g), ''], inc: ['Incomplete', ''], spike: ['Clock stopped', ''],
    sack: [`Sacked, ${yards(p.g).toLowerCase()}`, 'bad'], int: ['Intercepted', 'bad'], fg: [`Good from ${p.g} yards`, 'good'], miss: [`Missed from ${p.g} yards`, 'bad'] }[p.t];
}
const playName = p => p.n || { spike: 'Spike', fg: 'Field goal', miss: 'Field goal' }[p.t] || 'Play';
const playList = () => `<ol class="plays">${drive.plays.map(p => { const [text, how] = describe(p); return `<li class="${how}"><span>${playName(p)}</span><b>${text}</b></li>`; }).join('')}</ol>`;
function shareText() {
  const n = drive.plays.length, gained = Math.max(0, drive.los - drive.start), won = didWin();
  const kick = drive.plays[n - 1], line = drive.over === 'fg' ? `Won it with a ${kick.g} yard field goal, ${clock(drive.clock)} left`
    : drive.over === 'miss' ? `Missed a ${kick.g} yard field goal`
    : drive.over === 'td' ? `Touchdown in ${n} ${n === 1 ? 'play' : 'plays'}, ${clock(drive.clock)} left` : `Stopped after ${gained} ${gained === 1 ? 'yard' : 'yards'}`;
  const short = { td: () => 'TD', inc: () => 'Incomplete', spike: () => 'Spike', sack: p => `Sack ${p.g}`, int: () => 'Intercepted', fg: () => 'FG good', miss: () => 'FG missed' };
  return `Daily Drive #${dayNo}: ${won ? 'Won 🏈' : 'Lost'}\n${line}\n${drive.plays.map(p => short[p.t] ? short[p.t](p) : p.g > 0 ? '+' + p.g : p.g).join(', ')}`;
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
  show(`<h2>${drive.over === 'td' ? 'Touchdown, you win' : won ? 'It\'s good, you win' : 'Drive over'}</h2><p>${why}${won || drive.deficit ? '' : ` ${drive.opponent} wins it in overtime.`}</p>${playList()}<pre id="text" hidden></pre>${earned()}` +
    (daily && s ? `<div class="row stats"><div><b>${s.played}</b>played</div><div><b>${Math.round(s.wins / s.played * 100)}%</b>won</div><div><b>${s.streak}</b>streak</div><div><b>${s.best}</b>best</div></div>` : '') +
    `<div class="row">${daily ? '<button class="main" id="share">Copy result</button>' : ''}<button class="${daily ? '' : 'main'}" id="prac">${daily ? 'Practice' : 'New practice drive'}</button>${daily ? '' : '<button id="hm">Main menu</button>'}</div>` +
    '<div class="row"><button id="shop">Shop</button><button id="goals">Goals</button></div>' +
    (daily ? '<p class="note">A new drive arrives at midnight.</p>' : ''),
  { shop: () => { home(); shop('kit'); }, goals: () => { home(); goals(); }, prac: cue(practice, 'start'), hm: home, share: cue(async () => {
    try { await navigator.clipboard.writeText(shareText()); $('share').textContent = 'Copied'; }
    catch { $('text').textContent = shareText(); $('text').hidden = false; $('text').scrollIntoView({ block: 'nearest' }); $('share').textContent = 'Copy it above'; }
  }, 'copy') });
  const list = sheet.querySelector('.plays'); list.scrollTop = list.scrollHeight;      // start at the play that decided it
}
function playOver() {
  const r = play.result;
  let y = Math.round(r.y - drive.los);
  // Remember the drive's best moments for the goals.
  const b = drive.best = drive.best || { long: 0, yac: 0, kick: 0 }, ran = r.type === 'run' || r.type === 'td';
  if (ran) b.long = Math.max(b.long, y);
  if (ran && play.caught !== undefined) b.yac = Math.max(b.yac, Math.round(r.y - play.caught));
  if (r.type === 'td' && play.rush) b.runTd = true;
  if (r.type === 'fg') b.kick = S.kickYards(drive);
  S.applyPlay(drive, r); save(); if (drive.over) record();
  if (!play.kick) store.set(play.rush ? 'taughtRun' : 'taught', 1);
  aim = null; board();
  const done = drive.plays[drive.plays.length - 1], was = done.t;
  if (r.type === 'run' || r.type === 'sack') y = done.g;
  if (!play.kick) { done.n = play.name; save(); }
  A.play({ fg: 'good', miss: 'noGood', td: 'touchdown', int: 'intercept', sack: 'sack', inc: r.why === 'Broken up' ? 'swat' : 'drop', run: r.oob ? 'sideline' : 'tackle' }[r.type]);
  if (was === 'first') A.play('first', drive.los);
  if (drive.over === 'clock') A.play('horn');
  const text = { fg: 'It\'s good!', miss: 'No good', td: 'Touchdown!', int: 'Intercepted!', inc: 'Incomplete', sack: 'Sacked!', run: was === 'first' ? 'First down!' : yards(y) }[r.type];
  const first = was === 'first' ? yards(y) + '. ' : '', tips = store.get('tips') || 0;
  let sub = r.why || '';
  if (r.type === 'inc') sub += '. Clock stops';
  else if (r.type === 'sack') sub = yards(y);
  else if (r.type === 'run' && r.oob) sub = first + 'Out of bounds, clock stops';
  else if (r.type === 'run') { sub = first + (tips < 3 ? 'Tip: run out of bounds to stop the clock' : 'Clock is running'); store.set('tips', tips + 1); }
  call(text, sub);
  setTimeout(next, r.type === 'td' || play.kick ? 2000 : 1300);
}

// ---------- controls ----------
const pos = e => ({ x: e.clientX, y: e.clientY });
cv.addEventListener('pointerdown', e => {
  if (!play || aim) return;
  if (play.kick) {
    if (play.phase === 'aim') { drive.pending = 'kick'; drive.running = false; save(); A.play('tap'); S.tapKick(play); call('Tap to kick', 'Stop the bar past the white line'); }
    else if (play.phase === 'power') { S.tapKick(play); A.play('kick'); call(''); }
    return;
  }
  if (play.phase === 'set') {
    S.snap(play); drive.pending = true; drive.running = false; save(); call(''); A.play('snap');
  }
  // The press that snaps can also steer a run, or pull straight back into a throw.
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
  const x = ((p.x - r.left) / r.width * BW - MARGIN) / PX;
  play.steer = x < 2 ? -9 : x > S.WIDTH - 2 ? S.WIDTH + 9 : x;      // near the edge means run out of bounds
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
const volume = { music: 1, fx: 1, ...store.get('volume') };
for (const kind of ['music', 'fx']) A.volume(kind, volume[kind]);
function setMuted(on) { muted = on; store.set('muted', muted); showSound(); A.unlock(); }
function showSound() {
  A.mute(muted);
  $('sound').setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off');
  $('sound').innerHTML = `<svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true"><path d="M1 4h2v4H1zM3 3h1v6H3zM4 2h1v8H4zM5 1h1v10H5z${muted ? 'M7 4h1v1H7zM8 5h1v1H8zM9 6h1v1H9zM10 7h1v1h-1zM10 4h1v1h-1zM9 5h1v1H9zM8 6h1v1H8zM7 7h1v1H7z' : 'M7 4h1v4H7zM9 3h1v6H9z'}"/></svg>`;
}
$('menu').onclick = () => { A.play('tap'); home(); };
$('sound').onclick = () => { setMuted(!muted); A.play('sound'); };
$('info').onclick = () => { A.play('tap'); if ($('tab-guide')) home(); else info(); };
showSound();

// Sounds that follow the play from frame to frame.
let heard = { phase: '', notch: 0, second: 0 };
function listen() {
  const p = play, t = target(), notch = t ? Math.floor(S.dist(t, p.qb) / 4) : 0;
  if (notch && notch !== heard.notch) A.play('aim', notch);
  if (p && p.runner && heard.phase === 'air' && p.phase !== 'air') A.play('catch', p.runner.y);
  if (p && p.rush && heard.phase === 'live' && p.phase === 'run') A.play('handoff');
  const moving = p && !['set', 'aim', 'power', 'done'].includes(p.phase), ticking = drive.running && !$('game').classList.contains('menu');
  const second = moving ? Math.ceil(drive.clock - p.t) : ticking ? Math.ceil(drive.clock) : 0;
  if (second > 0 && second <= 30 && second !== heard.second) A.play('tick', second);
  heard = { phase: p ? p.phase : '', notch, second };
}

// ---------- drawing ----------
let BH = 300;
function resize() {
  fitSign();
  const r = cv.getBoundingClientRect(); if (!r.width) return;
  BH = Math.round(BW * r.height / r.width); cv.width = BW * 2; cv.height = BH * 2; g.setTransform(2, 0, 0, 2, 0, 0); g.imageSmoothingEnabled = false; if (drive) frameTeam();
}
const sizer = new ResizeObserver(resize); sizer.observe(cv);
const half = n => Math.round(n * 2) / 2;                       // the canvas has two dots per pixel, for finer detail
const sx = x => half(MARGIN + x * PX), sy = y => half(BH - (y - cam) * PX);
const rect = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

// ---------- players and fans ----------
const SKIN = ['#eab88c', '#c98d5d', '#96603a', '#62402a'], DARK = '#101114';
// Mixes a color toward white (k > 0) or black (k < 0).
const tint = (hex, k) => '#' + [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)).toString(16).padStart(2, '0'); }).join('');
const STRIDE = 12, STRIDE_YARDS = 3.4;                         // drawings per stride, and the ground it covers
const DIGIT = { 0: '757557', 1: '262227', 2: '717477', 3: '717177', 4: '557111', 5: '747177', 6: '747577', 7: '711222', 8: '757577', 9: '757177' };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// frame 0 stands; 1 to 12 are one full running stride. Our side is seen from behind, the defense from the front.
function paint(kit, { front = false, big = 0, skin = SKIN[1], number = 12, frame: f = 0, arms = [] } = {}) {
  const c = canvas(26, 30), q = c.getContext('2d'), m = 13;
  const r = (col, x, y, w, h) => { q.fillStyle = col; q.fillRect(x, y, w, h); };
  const both = (col, x, y, w, h) => { r(col, m - x - w, y, w, h); r(col, m + x, y, w, h); };
  const { H, S: stripe, J, W, P } = kit, wave = f ? Math.sin((f - 1) / STRIDE * Math.PI * 2) : 0, up = Math.abs(wave) > 0.8 ? 1 : 0, swing = Math.round(wave * 3), y = 2 - up;
  // legs: [left, right] lift off the ground
  const lift = [Math.round(Math.max(0, wave) * 5), Math.round(Math.max(0, -wave) * 5)];
  lift.forEach((l, i) => {
    const x = i ? m + 1 : m - 5 - big, w = 4 + big;
    r(P, x, y + 18, w, 5 - Math.ceil(l / 2) + up); r(tint(P, -0.25), i ? x + w - 1 : x, y + 18, 1, 5 - Math.ceil(l / 2));
    r(tint(J, -0.12), x + (i ? 0 : big), y + 22 - Math.floor(l / 2) + up, 4, 3 - (l > 2 ? 1 : 0)); r(DARK, x + (i ? 0 : big) - (front ? 0 : 0), 27 - l, 4, 2);
  });
  r(P, m - 5 - big, y + 16, 10 + big * 2, 4); r(tint(P, -0.35), m - 5 - big, y + 16, 10 + big * 2, 1);
  // arms swing opposite the legs
  [swing, -swing].forEach((s, i) => {
    const x = i ? m + 6 + big : m - 9 - big, top = y + 8 + (s < 0 ? 1 : 0), len = 5 - Math.max(0, s);
    if (arms[i]) { r(J, x, y + 6, 3, 5); r(W, x, y + 5, 3, 1); r(skin, x, y + 1, 3, 4); r('#f2f2ee', x, y - 1, 3, 2); return; }      // hand in the air
    r(J, x, top, 3, 4); r(W, x, top + 3, 3, 1); r(skin, x + (i ? 0 : 0), top + 4, 3, len); r(tint(skin, -0.2), i ? x + 2 : x, top + 4, 1, len); r('#f2f2ee', x, top + 4 + len, 3, 2);
  });
  // shoulder pads and jersey
  const wide = 7 + big;
  r(J, m - wide + 1, y + 7, wide * 2 - 2, 1); r(J, m - wide, y + 8, wide * 2, 4); r(J, m - 5 - big, y + 12, 10 + big * 2, 4);
  r(tint(J, 0.3), m - wide + 1, y + 7, wide * 2 - 2, 1); both(tint(J, -0.18), wide - 1, y + 9, 1, 3); both(tint(J, -0.18), 4 + big, y + 12, 1, 4);
  [...String(number)].forEach((d, k) => [...DIGIT[d]].slice(0, 6).forEach((bits, row) => { for (let b = 0; b < 3; b++) if (+bits & (4 >> b)) r(W, m - 4 + k * 4 + b + (k ? 1 : 0), y + 9 + row, 1, 1); }));
  // helmet
  r(H, m - 3, y - 1, 6, 1); r(H, m - 4, y, 8, 7); r(H, m - 3, y + 7, 6, 1);
  r(tint(H, 0.45), m - 3, y + 1, 1, 3); r(tint(H, -0.25), m + 3, y + 2, 1, 5);
  if (front) {
    r(stripe, m - 1, y - 1, 2, 4); r(skin, m - 3, y + 3, 6, 5); r(DARK, m - 2, y + 4, 1, 1); r(DARK, m + 1, y + 4, 1, 1);
    r('#c4c8ce', m - 4, y + 5, 8, 1); r('#c4c8ce', m - 3, y + 7, 6, 1); r('#c4c8ce', m - 1, y + 6, 1, 2);
  } else { r(stripe, m - 1, y - 1, 2, 8); r(skin, m - 2, y + 7, 4, 1); }
  // dark outline so players stand out from the grass
  const px = q.getImageData(0, 0, 26, 30), solid = (a, b) => a >= 0 && b >= 0 && a < 26 && b < 30 && px.data[(b * 26 + a) * 4 + 3] > 0;
  q.fillStyle = DARK;
  for (let b = 0; b < 30; b++) for (let a = 0; a < 26; a++) if (!solid(a, b) && (solid(a - 1, b) || solid(a + 1, b) || solid(a, b - 1) || solid(a, b + 1))) q.fillRect(a, b, 1, 1);
  return c;
}
const THEM = { H: '#16203a', S: '#ffffff', J: '#2257c9', W: '#ffffff', P: '#d8d3e6' };
const portrait = kit => paint(kit, { front: true }).toDataURL();
let kit, sprites = {}, stands = [];
// A small picture of a field for the shop.
function swatch(f) {
  const c = canvas(44, 30), q = c.getContext('2d'), r = (col, x, y, w, h) => { q.fillStyle = col; q.fillRect(x, y, w, h); }, line = f.line || '#f7f7f2';
  for (let x = 0; x < 11; x++) for (let y = 0; y < 3; y++) r(f.end[(x + y) & 1], x * 4, y * 4, 4, 4);
  for (let y = 0; y < 3; y++) { r(f.turf[y & 1], 0, 13 + y * 6, 44, 6); r(line, 0, 18 + y * 6, 44, 1); r(line, 14, 15 + y * 6, 2, 1); r(line, 28, 15 + y * 6, 2, 1); }
  r(line, 0, 12, 44, 1);
  return c.toDataURL();
}
// Puts on your uniform and field, or the ones you're trying in the shop.
let ground;
function dress(trying = {}) {
  ground = trying.field || R.FIELDS.find(f => f.id === wallet.field) || R.FIELDS[0];
  const k = trying.kit || R.KITS.find(k => k.id === wallet.kit) || R.KITS[0];
  if (k === kit) return;
  kit = k; sprites = {}; warmed = 0; stands = [0, 1].map(seats);
}
const NUMBERS = { ol: [72, 65, 54, 78, 63], wr: [11, 84, 18, 80], rush: [99, 91, 93, 97], df: [24, 31, 52, 21, 38, 55, 20] };
function sprite(team, role, i, frame) {
  const id = [team, role, i, frame].join();
  return sprites[id] = sprites[id] || paint(team === 'us' ? kit : THEM, {
    front: team === 'them', big: role === 'ol' || role === 'rush' ? 1 : 0, frame, skin: SKIN[(i * 7 + role.length * 3 + (team === 'us' ? 1 : 0)) % 4],
    number: role === 'qb' ? 12 : role === 'rb' ? 28 : NUMBERS[role][i % NUMBERS[role].length],
  });
}
// Draws every stride ahead of time, a few per frame between plays, so nothing stutters mid-play.
const CAST = [['us', 'qb', 1], ['us', 'rb', 2], ['us', 'ol', 5], ['us', 'wr', 4], ['them', 'rush', 11], ['them', 'df', 11]]
  .flatMap(([team, role, n]) => Array.from({ length: n * (STRIDE + 1) }, (_, k) => [team, role, Math.floor(k / (STRIDE + 1)), k % (STRIDE + 1)]));
let warmed = 0;
function warm() { for (let n = 0; n < 4 && warmed < CAST.length; n++) sprite(...CAST[warmed++]); }
// The crowd, drawn once sitting and once on its feet. Plenty of fans wear your colors.
const STAND = 260;
function seats(cheering) {
  const c = canvas(BW * 2, STAND * 2), q = c.getContext('2d'), rnd = S.rng(5);
  const r = (col, x, y, w, h) => { q.fillStyle = col; q.fillRect(x, y, w, h); };
  const shirts = [kit.J, kit.J, kit.H, kit.H, kit.S, '#2257c9', '#d9d9d2', '#4a4f57', '#7b8794', '#a33b32'], hair = ['#1b1410', '#3a2415', '#6b4423', '#b98a4a', '#8d8d8d'];
  r('#24272c', 0, 0, c.width, c.height);
  for (let row = 0, y = c.height - 22; y > -20; row++, y -= 15) {
    r('#3a3e45', 0, y + 15, c.width, 2); r('#191b1f', 0, y + 13, c.width, 2);
    for (let x = (row % 2) * 5 - 4; x < c.width; x += 11) {
      const a = rnd(), shirt = shirts[Math.floor(rnd() * shirts.length)], skin = SKIN[Math.floor(rnd() * 4)], top = hair[Math.floor(rnd() * 5)], cap = rnd() < 0.3, lean = Math.floor(rnd() * 3) - 1, up = cheering ? rnd() < 0.7 : rnd() < 0.06;
      if (a < 0.07 || Math.abs((x + 400) % 134 - 66) < 7) { r('#4a4f57', x + 1, y + 9, 8, 4); continue; }   // empty seat or aisle
      const h = y - (up ? 3 : 0) + (up ? 0 : Math.abs(lean));
      if (up) { r(skin, x, h - 1, 2, 6); r(skin, x + 8, h - 1, 2, 6); r(shirt, x, h + 5, 10, 3); }
      r(shirt, x + 1, h + 6, 8, 9); r(tint(shirt, -0.25), x + 7, h + 7, 2, 8); if (!up) { r(shirt, x, h + 8, 10, 4); r(skin, x, h + 12, 2, 2); r(skin, x + 8, h + 12, 2, 2); }
      r(skin, x + 3 + lean, h, 4, 6); r(cap ? kit.H : top, x + 2 + lean, h - 1, 6, 2); if (!cap) r(top, x + 2 + lean, h + 1, 1, 2);
      r(DARK, x + 3 + lean, h + 3, 1, 1); r(DARK, x + 6 + lean, h + 3, 1, 1); if (up) r('#5a1f1a', x + 4 + lean, h + 4, 2, 1);
    }
  }
  const dark = q.createLinearGradient(0, 0, 0, c.height); dark.addColorStop(0, 'rgba(13,14,16,.9)'); dark.addColorStop(1, 'rgba(13,14,16,.1)');
  q.fillStyle = dark; q.fillRect(0, 0, c.width, c.height);
  return c;
}
dress();
const FONT = { 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7] };
function num(n, x, y, c0) {
  [...String(n)].forEach((c, k) => FONT[c].forEach((bits, r) => { for (let b = 0; b < 3; b++) if (bits & (4 >> b)) rect(c0, x + k * 8 + b * 2, y + r * 2, 2, 2); }));
}

function field() {
  const { turf, end, own } = ground, line = ground.line || '#f7f7f2';
  rect(tint(turf[0], -0.12), 0, 0, BW, BH);
  const L = sx(0), W = S.WIDTH * PX;
  for (let y = -10; y < 100; y += 5) rect((y / 5) & 1 ? turf[1] : turf[0], L, sy(y + 5), W, 25);
  for (let y = 0; y <= 100; y += 5) rect(line + '80', L, sy(y), W, 1);
  for (let y = 1; y < 100; y++) if (y % 5) { rect(line + '66', sx(12), sy(y), 2, 1); rect(line + '66', sx(24), sy(y), 2, 1); }
  for (let y = 10; y < 100; y += 10) { const n = y > 50 ? 100 - y : y; num(n, sx(1.2), sy(y) - 5, line + '8c'); num(n, sx(32), sy(y) - 5, line + '8c'); }
  for (const [y, c, c2] of [[100, ...end], [-10, ...own]]) {
    rect(c, L, sy(y + 10), W, 50);
    for (let a = 0; a < 18; a++) for (let b = 0; b < 5; b++) if ((a + b) & 1) rect(c2, L + a * 10, sy(y + 10) + b * 10, 10, 10);
  }
  rect(line, L - 2, sy(110), 2, 600); rect(line, L + W, sy(110), 2, 600);
  rect(line, L, sy(100) - 1, W, 2); rect(line, L - 2, sy(110) - 2, W + 4, 2); rect(line, L - 2, sy(-10), W + 4, 2);      // goal line, and the back of each end zone
  const top = sy(112);
  if (top > 0) {
    rect('#101114', 0, top - 400, BW, 400);
    // After a win, two halves of the crowd take turns jumping up.
    const won = drive && didWin(), beat = Math.floor(last / 230) & 1;
    for (let k = 0; k < 8; k++) g.drawImage(stands[won && (k + beat) & 1 ? 1 : 0], k * 50, 0, 50, STAND * 2, k * 25, top - 4 - STAND, 25, STAND);
    rect('#16203a', 0, top - 4, BW, 4);
  }
  rect('#ffd23f', sx(18) - 1, sy(110) - 8, 2, 10); rect('#ffd23f', sx(18) - 16, sy(110) - 9, 32, 2);
  rect('#ffd23f', sx(18) - 16, sy(110) - 30, 2, 22); rect('#ffd23f', sx(18) + 14, sy(110) - 30, 2, 22);
}
// Legs turn over with the ground covered, so they match each player's speed on any screen.
const steps = new WeakMap();
function stride(p, i) {
  let s = steps.get(p);
  if (!s) steps.set(p, s = { x: p.x, y: p.y, far: i * 0.9, at: -1 });
  const d = Math.hypot(p.x - s.x, p.y - s.y);
  if (d > 0.005) { s.far += d; s.x = p.x; s.y = p.y; s.at = last; }
  return s.at >= 0 && last - s.at < 120 ? 1 + Math.floor(s.far / STRIDE_YARDS * STRIDE) % STRIDE : 0;
}
function man(p, team, moving, i, role) {
  const f = stride(p, i) * (moving ? 1 : 0), x = sx(p.x), y = sy(p.y);
  g.fillStyle = 'rgba(10,20,10,.35)'; g.beginPath(); g.ellipse(x, y, 6, 2, 0, 0, 7); g.fill();
  g.drawImage(sprite(team, role, i, f), x - 6.5, y - 14, 13, 15);
}
function pigskin(x, y) {
  rect(DARK, x - 3, y - 1.5, 6, 3); rect(DARK, x - 2, y - 2, 4, 4);
  rect('#8a4b22', x - 2.5, y - 1, 5, 2); rect('#8a4b22', x - 1.5, y - 1.5, 3, 3); rect('#b06a38', x - 1.5, y - 1.5, 3, .5);
  rect('#f7f7f2', x - 1, y - .5, 2, .5); rect('#f7f7f2', x - 2, y - 1, .5, 2); rect('#f7f7f2', x + 1.5, y - 1, .5, 2);
}
function ring(x, y, c) { g.strokeStyle = c; g.lineWidth = 1; g.beginPath(); g.ellipse(sx(x) + .5, sy(y) + .5, 9, 6, 0, 0, 7); g.stroke(); rect(c, sx(x), sy(y), 1, 1); }

// The title hops letter by letter, and the big button glows, on the same beat as the stadium.
const title = $('title'), calm = matchMedia('(prefers-reduced-motion: reduce)');
title.innerHTML = title.textContent.split(' ').map(w => `<span>${[...w].map(c => `<i>${c}</i>`).join('')}</span>`).join(' ');
const letters = [...title.querySelectorAll('i')];
function stadium() {
  const now = A.beat(), beat = calm.matches ? 0 : now === null ? last / 60000 * A.TEMPO : now, k = BW / cv.clientWidth, home = $('game').classList.contains('home');
  letters.forEach((l, i) => { const u = (beat * 3 - i) % 12; l.style.transform = u > 0 && u < 2 ? `translateY(${-Math.round(Math.sin(u / 2 * Math.PI) * 9)}px)` : ''; });
  if ($('go')) $('go').style.setProperty('--hit', calm.matches ? 0 : ((1 - beat % 1) ** 2).toFixed(2));
  M.draw({ g, w: BW, h: BH, beat, kit, ground, stands, skins: SKIN, paint, pigskin, bright: [kit.J, kit.H, kit.S].sort((a, b) => glow(b) - glow(a))[0],
    title: { x: title.offsetLeft * k, y: title.offsetTop * k, w: title.offsetWidth * k, h: title.offsetHeight * k }, floor: home ? sheet.offsetTop * k : BH * 0.5 });
}
// How colorful a color is, to pick the one from your uniform that looks best in lights.
const glow = hex => { const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return Math.max(...v) - Math.min(...v) + Math.max(...v) / 9; };

function draw() {
  if ($('game').classList.contains('stadium')) return stadium();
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
    ...s.ol.map((p, i) => [p, 'us', live, i, 'ol']), [s.qb, 'us', false, 0, 'qb'],
    ...(s.rb ? [[s.rb, 'us', live && !s.kick, 1, 'rb']] : []),
    ...s.wr.map((p, i) => [p, 'us', live && (s.rush || p === s.runner || (s.phase !== 'run' && !!p.path[p.leg]) || (s.phase === 'air' && p === s.target)), i, 'wr']),
    ...s.df.map((p, i) => [p, 'them', live, i, p.role === 'rush' ? 'rush' : 'df']),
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
    for (let k = 2; k < s.yards; k += 2) rect('#f7f7f2', sx(x0 + a * k), sy(y0 + k), 2, 2);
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
  requestAnimationFrame(tick);                               // first, so one bad frame can't freeze the game
  const dt = Math.min(0.05, (ms - last) / 1000); last = ms;
  runClock(dt);
  if (play && play.phase !== 'done') {
    if (aim && carrying()) steerTo(aim.b);
    acc += dt;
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
    const want = Math.max(play.qb.y - thumbRoom(), focus - BH / PX * 0.5);
    cam += (want - cam) * Math.min(1, dt * 7);
  }
  showMenuButton(); $('wind').hidden = !(play && play.kick);
  if (!play || play.phase === 'set') warm();
  draw();
}
resize(); home(); requestAnimationFrame(tick);
}
