// Daily Drive: the main menu's stadium. Everything here moves on the beat of the menu music.
// ui.js calls Menu.draw every frame with the beat; drawing uses the same low-res pixels as the game.
(function (root) {
  const LIGHT = '#fff3c4', GOLD = '#ffd23f', RED = '#e02d27', CREAM = '#f7f7f2', NIGHT = ['#0b1026', '#10173a', '#18204b', '#232a5c', '#33346c'];
  const wave = n => Math.sin(n * Math.PI), dots = (i, n = 1) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5; return v - Math.floor(v); };

  // The squad, back row first. x is the spot across the screen, size is drawing dots per sprite pixel.
  const SQUAD = [
    { x: 27, n: 72, big: 1, skin: 1, size: 2, up: 17 }, { x: 173, n: 63, big: 1, skin: 2, size: 2, up: 17 },
    { x: 75, n: 80, big: 0, skin: 3, size: 2, up: 17 }, { x: 125, n: 18, big: 0, skin: 0, size: 2, up: 17 },
    { x: 48, n: 84, big: 0, skin: 2, size: 3, up: 3 }, { x: 152, n: 28, big: 0, skin: 3, size: 3, up: 3 },
    { x: 100, n: 12, big: 0, skin: 0, size: 3, up: 0, ball: true },
  ];
  // The dance follows the song: a side step in the intro, then high knees and fist pumps, then jumps and a wave.
  // Returns [drawing, left arm up, right arm up, sideways, height].
  function dance(beat, x) {
    const b = Math.floor(beat), f = beat - b, hop = wave(f), odd = b & 1, bar = Math.floor(b / 4) % 20;
    const step = odd ? 4 : 10, side = (odd ? 1 : -1) * Math.min(1, f * 4) * 2 + (odd ? -1 : 1) * Math.max(0, 1 - f * 4) * 2;
    if (bar < 4) return [step, 0, 0, side, hop * 1.5];
    if (bar < 12) return bar & 1 ? [step, odd, 1 - odd, side, hop * 3] : [1 + Math.floor(beat * 6) % 12, 0, 0, 0, hop * 1.5];
    if (bar & 1) { const near = Math.max(0, 1 - Math.abs((beat % 4) / 3.4 * 220 - 10 - x) / 45); return [near > 0.2 ? 0 : step, near > 0.2, near > 0.2, 0, near * 9]; }
    return odd ? [0, 0, 0, 0, hop] : [0, 1, 1, 0, hop * 8];
  }

  let back, backId = '', poses = {}, posesFor;
  // Sky and field never move, so they're drawn once and reused until the screen or your field changes.
  function backdrop(o, wall) {
    const id = [o.w, o.h, wall, o.ground.id].join();
    if (id === backId) return back;
    backId = id; back = document.createElement('canvas'); back.width = o.w * 2; back.height = o.h * 2;
    const q = back.getContext('2d'), r = (c, x, y, w, h) => { q.fillStyle = c; q.fillRect(x, y, w, h); };
    q.scale(2, 2);
    NIGHT.forEach((c, i) => r(c, 0, Math.round(wall * i / 5), o.w, wall));
    for (let i = 1; i < 5; i++) for (let x = 0; x < o.w; x += 4) r(NIGHT[i], x + (i & 1) * 2, Math.round(wall * i / 5) - 2, 2, 2);      // rough edges between the bands of sky
    for (let i = 0; i < 46; i++) r(i % 5 ? '#8f97c9' : CREAM, Math.floor(dots(i) * o.w), Math.floor(dots(i, 2) * wall * 0.7), i % 9 ? 1 : 1.5, i % 9 ? 1 : 1.5);
    const { turf, line = CREAM } = o.ground, deep = o.h - wall, at = i => wall + Math.round(deep * (i / 11) ** 1.7);
    for (let i = 0; i < 11; i++) { r(turf[i & 1], 0, at(i), o.w, at(i + 1) - at(i)); if (i) r(line + '59', 0, at(i), o.w, i > 5 ? 1.5 : 1); }
    for (let y = wall; y < o.h; y++) for (const k of [-3, -1, 1, 3]) r(line + '73', Math.round(o.w / 2 + k * 24 * (1 + (y - wall) / deep * 1.6)), y, k * k > 1 ? 1.5 : 1, (y - wall) % 9 < 5 || k * k > 1 ? 1 : 0);
    const dim = q.createLinearGradient(0, wall, 0, o.h); dim.addColorStop(0, 'rgba(8,10,20,0)'); dim.addColorStop(1, 'rgba(8,10,20,.72)');
    q.fillStyle = dim; q.fillRect(0, wall, o.w, deep);
    return back;
  }
  function pose(o, i, frame, l, r) {
    if (posesFor !== o.kit) { poses = {}; posesFor = o.kit; }
    const m = SQUAD[i], id = [i, frame, l ? 1 : 0, r ? 1 : 0].join();
    return poses[id] = poses[id] || o.paint(o.kit, { front: true, big: m.big, skin: o.skins[m.skin], number: m.n, frame, arms: [l, r] });
  }

  // o: { g, w, h, beat, title: {x, y, w, h}, floor (where the buttons start), kit, ground, stands, skins, paint, pigskin }
  function draw(o) {
    const { g, w, beat, title } = o, b = Math.floor(beat), f = beat - b, hit = (1 - f) ** 2, bar = Math.floor(b / 4) % 20;
    const rect = (c, x, y, ww, h) => { g.fillStyle = c; g.fillRect(x, y, ww, h); }, half = n => Math.round(n * 2) / 2;
    const feet = Math.round(o.floor) - 7, wall = feet - 27, tall = Math.max(30, Math.min(100, (wall - title.y - title.h) * 0.8 + 14)), rim = Math.round(wall - 9 - tall);
    g.drawImage(backdrop(o, wall), 0, 0, w, o.h);

    // fireworks each time the tune starts a new four bar line
    const since = beat % 16;
    if (beat >= 16 && since < 5) for (let k = 0; k < 4; k++) {
      const t = (since - k * 0.7) / 2; if (t < 0 || t > 1) continue;
      const seed = Math.floor(beat / 16) * 4 + k, x = (k & 1 ? 0.72 : 0.08) * w + dots(seed) * w * 0.2, y = title.y + title.h * 0.4 + dots(seed, 3) * Math.max(20, rim - title.y - title.h * 0.4), far = (1 - (1 - t) ** 3) * 27;
      g.globalAlpha = Math.min(1, (1 - t) * 1.8);
      for (let p = 0; p < 24; p++) { const a = p / 12 * Math.PI, d = far * (p & 1 ? 1 : 0.6); rect([GOLD, RED, CREAM, '#7fb4ff'][(k + (p & 1)) % 4], half(x + Math.cos(a) * d), half(y + Math.sin(a) * d + t * t * 9), 1.5, 1.5); }
      g.globalAlpha = 1;
    }

    // the crowd: sides take turns in the quiet parts, then a wave runs around the stands
    rect('#101114', 0, rim - 3, w, tall + 14); rect('#4a4f57', 0, rim - 3, w, 1.5);
    const sweep = (beat * 2.5) % 15 - 2;
    for (let k = 0; k < 10; k++) {
      const up = bar < 4 ? (b >> 1) % 2 === (k < 5 ? 0 : 1) : bar < 12 ? (k + b) & 1 : Math.abs(k - sweep) < 1.8;
      g.drawImage(o.stands[up ? 1 : 0], k * 40, o.stands[0].height - tall * 2, 40, tall * 2, k * 20, wall - 9 - tall - (up ? half(wave(f) * 1.5) : 0), 20, tall);
    }
    for (let k = 0; k < 3; k++) if (f < 0.16 && bar >= 4) { const x = Math.floor(dots(b * 3 + k) * w), y = Math.floor(rim + 4 + dots(b * 3 + k, 2) * (tall - 12)); rect('#ffffff', x - 1.5, y, 4, 1); rect('#ffffff', x, y - 1.5, 1, 4); }

    // floodlights on both sides, swinging their beams over the field
    [[15, 1], [w - 15, -1]].forEach(([x, s], i) => {
      const on = (b + i) & 1, aim = w / 2 + s * 18 + Math.sin(beat * Math.PI / 4 + i * 2) * 52, y = rim - 17;
      g.fillStyle = `rgba(255,243,196,${0.07 + on * hit * 0.07})`;
      g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.lineTo(aim + 34, feet + 8); g.lineTo(aim - 34, feet + 8); g.fill();
      rect('#2b2f38', x - 1, y, 2, rim - y); rect('#2b2f38', x - 12, y - 6, 24, 11);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 2; r++) rect(on ? '#ffffff' : LIGHT, x - 10.5 + c * 5.5, y - 4.5 + r * 4.5, 4, 3);
    });

    // light strip along the wall: bars of light run out from the middle on the beat
    rect('#101114', 0, wall - 9, w, 9);
    for (let c = 0; c < w / 5; c++) { const d = Math.abs(c - w / 10 + 0.5), lit = (Math.floor(d - beat * 8) % 8 + 8) % 8; rect(lit < 3 ? o.bright : lit < 4 ? GOLD : '#2a2d35', c * 5 + 0.5, wall - 7, 4, 5); }

    // the title's scoreboard, with bulbs chasing around the edge
    const { x, y, w: tw, h: th } = title;
    for (const px of [x + 14, x + tw - 18]) rect('#2b2f38', px, y + th, 4, Math.max(0, rim - y - th));
    rect('#05060a', x - 2, y - 2, tw + 4, th + 4); rect('#1d1f22', x, y, tw, th); rect('#101114', x + 5, y + 5, tw - 10, th - 10);
    const across = Math.round((tw - 5) / 7), down = Math.round((th - 5) / 7), step = Math.floor(beat * 2);
    const bulb = (i, bx, by) => { const lit = ((i - step) % 3 + 3) % 3 === 0; rect(lit ? GOLD : '#6b5a24', half(bx), half(by), 2, 2); if (lit) rect('#fff8d8', half(bx), half(by), 1, 1); };
    for (let i = 0; i <= across; i++) { bulb(i, x + 1.5 + i * (tw - 5) / across, y + 1.5); bulb(-i - down + 300, x + 1.5 + i * (tw - 5) / across, y + th - 3.5); }
    for (let i = 1; i < down; i++) { bulb(300 - i, x + 1.5, y + 1.5 + i * (th - 5) / down); bulb(i + across, x + tw - 3.5, y + 1.5 + i * (th - 5) / down); }

    // the squad, in your uniform
    SQUAD.forEach((m, i) => {
      const [frame, l, r, side, high] = dance(beat, m.x), s = m.size / 2, px = half(m.x / 200 * w + side), py = feet - m.up;
      g.fillStyle = 'rgba(5,8,16,.45)'; g.beginPath(); g.ellipse(px, py, 11 * s - high * 0.5, 3 * s, 0, 0, 7); g.fill();
      g.drawImage(pose(o, i, frame, l, m.ball ? 1 : r), px - 13 * s, half(py - 28.5 * s - high), 26 * s, 30 * s);
      if (!m.ball) return;
      const u = beat % 2 / 2, turn = Math.floor(beat * 4) % 4;     // number 12 flips the ball up every two beats
      g.save(); g.translate(half(px + 7.5 * s), half(py - 29.5 * s - high * (1 - wave(u)) - wave(u) * 24)); g.rotate(turn * Math.PI / 2); g.scale(1.5, 1.5); o.pigskin(0, 0); g.restore();
    });
  }
  root.Menu = { draw };
})(window);
