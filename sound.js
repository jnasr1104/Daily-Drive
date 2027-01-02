// Daily Drive: sound effects and menu music, all made in code (no audio files).
// Everything musical uses one scale, and notes climb as the drive nears the end zone.
// At the end, the drive plays back as a tune: one note or more for each play.
(function (root) {
  const VOLUME = 0.9, CROWD = 0.2, MUSIC = 0.5;                 // overall loudness; crowd cheer at the snap; menu music
  const SCALE = [0, 2, 4, 7, 9];                                // D major pentatonic
  const note = n => 146.83 * 2 ** (Math.floor(n / 5) + SCALE[((n % 5) + 5) % 5] / 12);
  const climb = yard => 5 + Math.round(Math.max(0, Math.min(100, yard)) / 100 * 5);   // field position to scale step

  let ac = null, out = null, fx = null, tunes = null, dest = null, hiss = null, crowd = null, muted = false, clearAt = 0;
  const level = { music: 1, fx: 1 };                            // the player's two volume sliders, 0 to 1
  const loud = v => v * v;                                      // ears hear volume this way, so the middle of a slider sounds like half

  function open() {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    const limit = ac.createDynamicsCompressor();
    limit.threshold.value = -10; limit.ratio.value = 12; limit.attack.value = 0.002;
    out = ac.createGain(); out.gain.value = muted ? 0 : VOLUME;
    out.connect(limit); limit.connect(ac.destination);
    fx = ac.createGain(); fx.gain.value = loud(level.fx); fx.connect(out); dest = fx;
    tunes = ac.createGain(); tunes.gain.value = loud(level.music); tunes.connect(out);
    hiss = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    makeCrowd();
  }

  // A crowd cheering, built from separate voices so it sounds like people and not like wind.
  // Each voice sings "aah" or "ooh" at its own pitch, rising then falling. Built a voice at a time so the game never stutters.
  function makeCrowd() {
    const RATE = 16000, SEC = 2.4, buf = ac.createBuffer(1, RATE * SEC, RATE), d = buf.getChannelData(0), VOICES = 26;
    const VOWELS = [[750, 1200, 2500], [450, 850, 2400]];
    const voice = v => {
      const pitch = 150 + Math.random() * 290, bend = 0.08 + Math.random() * 0.22, wob = 4 + Math.random() * 3, from = Math.random() * 0.45;
      const len = 0.8 + Math.random() * 1.1, vowel = VOWELS[v % 3 ? 0 : 1], parts = [];
      for (let h = 1; h <= 9; h++) parts.push([h, vowel.reduce((a, f, i) => a + Math.exp(-(((h * pitch - f) / 220) ** 2)) / (i + 1), 0.06) / Math.sqrt(h), Math.random() * 6.28]);
      let ph = 0;
      for (let i = Math.floor(from * RATE), n = 0; i < d.length && n < len * RATE; i++, n++) {
        const u = n / (len * RATE), env = Math.min(1, u * 7) * (1 - u) ** 1.2;
        ph += 2 * Math.PI * pitch * (1 + bend * Math.sin(Math.PI * u) + 0.012 * Math.sin(n / RATE * wob * 6.28)) / RATE;
        let x = 0;
        for (const [h, a, p] of parts) x += a * Math.sin(ph * h + p);
        d[i] += x * env;
      }
    };
    const claps = () => {
      for (let k = 0; k < 60; k++) {
        const at = Math.floor((0.1 + Math.random() * 2) * RATE), loud = 0.5 + Math.random() * 0.9;
        for (let i = 0; i < 130 && at + i < d.length; i++) d[at + i] += (Math.random() * 2 - 1) * loud * Math.exp(-i / 28);
      }
      let top = 0; for (const x of d) top = Math.max(top, Math.abs(x));
      for (let i = 0; i < d.length; i++) d[i] /= top;
      crowd = buf;
    };
    let v = 0;
    const work = () => { if (v < VOICES) { voice(v++); setTimeout(work, 0); } else claps(); };
    setTimeout(work, 0);
  }

  // ---------- building blocks ----------
  // vol is the peak; the sound fades out over dur. "to" slides the pitch.
  // hold keeps it at full volume for a while first.
  function shape(vol, t, dur, attack, hold = 0) {
    const a = ac.createGain();
    a.gain.setValueAtTime(0.0001, t);
    a.gain.linearRampToValueAtTime(vol, t + attack);
    if (hold) a.gain.setValueAtTime(vol, t + attack + hold);
    a.gain.exponentialRampToValueAtTime(vol * 0.03, t + dur);
    a.gain.linearRampToValueAtTime(0, t + dur + 0.015);
    a.connect(dest);
    return a;
  }
  function tone(at, freq, dur, { type = 'square', vol = 0.12, to, attack = 0.004, hold } = {}) {
    const t = ac.currentTime + at, o = ac.createOscillator();
    if (type.length) o.type = type; else o.setPeriodicWave(type);
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    o.connect(shape(vol, t, dur, attack, hold)); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(at, dur, { vol = 0.3, type = 'bandpass', freq = 1000, to, q = 1, attack = 0.004 } = {}) {
    const t = ac.currentTime + at, n = ac.createBufferSource(), f = ac.createBiquadFilter();
    n.buffer = hiss; n.loop = true;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    n.connect(f); f.connect(shape(vol, t, dur, attack));
    n.start(t, Math.random()); n.stop(t + dur + 0.02);
  }
  function cheer(at, vol, { rate = 1, attack = 0.25, dur = 2.3 } = {}) {
    if (!crowd) return;
    const t = ac.currentTime + at, n = ac.createBufferSource();
    n.buffer = crowd; n.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    n.connect(shape(vol, t, dur, attack)); n.start(t);
    n.stop(t + dur + 0.02);
  }
  const pluck = (at, n, dur = 0.16, vol = 0.11) => { tone(at, note(n), dur, { vol }); tone(at, note(n) * 2, dur * 0.6, { type: 'triangle', vol: vol * 0.7 }); };
  const thump = (at, freq = 150, vol = 0.5, dur = 0.16) => tone(at, freq, dur, { type: 'triangle', vol, to: 42 });   // triangle, so phone speakers can play it
  function whistle(at, dur) {
    for (let k = 0; k < dur; k += 0.035) tone(at + k, 2050 + (Math.round(k / 0.035) % 2) * 190, 0.045, { type: 'triangle', vol: 0.15 });
    noise(at, dur, { freq: 2300, q: 6, vol: 0.2 });
  }

  // ---------- the sounds ----------
  const SOUNDS = {
    // menus
    tap() { tone(0, note(10), 0.05, { vol: 0.07 }); },
    start() { [5, 7, 8, 10].forEach((n, i) => pluck(i * 0.075, n)); thump(0.3); },
    pick(kind) { pluck(0, 7 + kind, 0.09); pluck(0.06, 8 + kind * 2, 0.14); },            // deeper plays sound higher
    unlock() { [7, 9, 11, 14].forEach((n, i) => pluck(i * 0.07, n, i === 3 ? 0.4 : 0.12)); thump(0.21); },
    copy() { pluck(0, 12, 0.08); pluck(0.08, 15, 0.22); },
    sound() { pluck(0, 8, 0.08); pluck(0.07, 10, 0.14); },

    // between plays
    fourth() { [0, 0.16, 0.32, 0.4, 0.48].forEach((t, i) => thump(t, 120 + i * 12, 0.35 + i * 0.04)); },
    timeout() { whistle(0, 0.16); whistle(0.22, 0.3); },
    hurry() { [0, 0.1, 0.2].forEach((t, i) => { noise(t, 0.05, { freq: 1700, vol: 0.35 }); tone(t, note(6 + i), 0.07, { vol: 0.08 }); }); },
    spike() { tone(0, 700, 0.09, { type: 'triangle', vol: 0.15, to: 180 }); thump(0.09, 190, 0.6); noise(0.09, 0.07, { freq: 900, vol: 0.4 }); },

    // the play
    snap() {                                                                             // "hut, hut", then pads
      [0, 0.09].forEach(t => tone(t, 210, 0.06, { type: 'sawtooth', vol: 0.16, to: 130 }));
      noise(0.16, 0.1, { freq: 500, vol: 0.45 }); thump(0.16, 110, 0.35);
      cheer(0.1, CROWD);
    },
    aim(notch) { tone(0, 260 + notch * 45, 0.025, { type: 'triangle', vol: 0.1 }); },     // ratchets up with the pull
    throw(hang) {                                                                         // lasts as long as the ball is up
      noise(0, 0.16, { freq: 700, to: 2600, vol: 0.45 });
      tone(0.03, 520, hang / 2, { type: 'sine', vol: 0.05, to: 1150, attack: 0.05 });
      tone(0.03 + hang / 2, 1150, hang / 2, { type: 'sine', vol: 0.04, to: 520, attack: 0.02 });
    },
    catch(yard) { noise(0, 0.05, { freq: 1300, vol: 0.5 }); pluck(0.01, climb(yard) + 2, 0.14); },
    handoff() { noise(0, 0.05, { freq: 800, vol: 0.35 }); thump(0.02, 120, 0.25, 0.09); },
    kick() { thump(0, 210, 0.75, 0.2); noise(0, 0.06, { freq: 900, vol: 0.5 }); cheer(0.1, CROWD * 0.8); },
    good() { whistle(0, 0.16); [5, 8, 10, 12].forEach((n, i) => pluck(0.2 + i * 0.1, n, i === 3 ? 0.7 : 0.18, 0.13)); cheer(0, 0.5, { attack: 0.1 }); },
    noGood() { tone(0, 1250, 0.3, { type: 'triangle', vol: 0.12, to: 900 }); [4, 2, 0].forEach((n, i) => tone(0.25 + i * 0.17, note(n), i === 2 ? 0.5 : 0.16, { type: 'triangle', vol: 0.15 })); },
    tick(left) {                                                                         // a soft tick, tock; firmer in the last 10 seconds
      const f = left % 2 ? 1 : 0.8, v = left <= 10 ? 1.7 : 1;
      noise(0, 0.03, { freq: 2600 * f, q: 3, vol: 0.2 * v });
      tone(0, (left <= 5 ? 1500 : 1100) * f, 0.03, { type: 'triangle', vol: 0.05 * v });
    },

    // how it ended
    tackle() { noise(0, 0.13, { type: 'lowpass', freq: 1400, to: 200, vol: 0.55 }); thump(0, 130, 0.55); },
    sack() { noise(0, 0.25, { type: 'lowpass', freq: 1800, to: 120, vol: 0.7 }); thump(0, 170, 0.7, 0.3); tone(0.12, 220, 0.35, { vol: 0.09, to: 82 }); },
    sideline() { noise(0, 0.08, { freq: 600, vol: 0.3 }); whistle(0.08, 0.2); },
    drop() { [0, 0.15, 0.25].forEach((t, i) => thump(t, 170 - i * 20, 0.4 / (i + 1), 0.09)); tone(0.05, note(4), 0.2, { type: 'triangle', vol: 0.1, to: note(2) }); },
    swat() { noise(0, 0.05, { freq: 2100, vol: 0.6 }); this.drop(); },
    first(yard) { const n = climb(yard); [0, 2, 4].forEach((k, i) => pluck(0.12 + i * 0.08, n + k)); noise(0.1, 0.7, { freq: 900, vol: 0.12, attack: 0.15 }); },
    intercept() {
      [7, 5.9, 4.8, 3].forEach((n, i) => tone(i * 0.15, 146.83 * 2 ** (n / 5), i === 3 ? 0.6 : 0.16, { type: 'sawtooth', vol: 0.14 }));
      noise(0, 1.1, { freq: 700, to: 260, vol: 0.4, attack: 0.12 });                     // the crowd groans
    },
    touchdown() {
      [5, 7, 8, 10, 8, 10, 12].forEach((n, i) => { const t = [0, 0.1, 0.2, 0.3, 0.52, 0.62, 0.72][i]; pluck(t, n, i === 6 ? 0.8 : 0.2, 0.13); pluck(t, n - 3, i === 6 ? 0.8 : 0.2, 0.06); });
      [0, 0.3, 0.72].forEach(t => thump(t, 140, 0.5));
      cheer(0, 0.55, { attack: 0.1 }); cheer(0.5, 0.4, { rate: 1.1, attack: 0.2 });       // the crowd roars
    },
    horn() { [110, 138.6, 165].forEach(f => tone(0, f, 0.95, { type: 'sawtooth', vol: 0.16, attack: 0.03 })); clearAt = ac.currentTime + 1; },

    // The whole drive as a tune. Good plays step up the scale, bad ones fall.
    tune(plays, won) {
      let n = 5, t = Math.max(0.15, clearAt - ac.currentTime);
      const beat = Math.min(0.17, 2.6 / plays.length);
      for (const p of plays) {
        if (p.t === 'gain') pluck(t, n += p.g > 0 ? 1 : 0, beat);
        else if (p.t === 'first') { pluck(t, n += 1, beat * 0.6); pluck(t + beat / 2, n += 1, beat); }
        else if (p.t === 'sack') tone(t, note(n -= 2), beat, { type: 'sawtooth', vol: 0.09 });
        else if (p.t === 'inc' || p.t === 'spike') noise(t, 0.05, { freq: p.t === 'inc' ? 450 : 1700, vol: 0.3 });
        n = Math.max(2, Math.min(14, n)); t += beat;
      }
      if (won) [10, 12, 15].forEach((k, i) => pluck(t + i * 0.07, k, i === 2 ? 0.6 : 0.15));
      else { tone(t + 0.05, note(3), 0.3, { type: 'triangle', vol: 0.16 }); tone(t + 0.3, note(0), 0.7, { type: 'triangle', vol: 0.16 }); }
    },
  };

  // ---------- menu music ----------
  // An arcade tune in the same key as the sound effects. Each bar has 16 steps.
  // Letters are notes of D major going up from a = D; "-" holds the note and "." is a rest.
  // Bass: 0 is the chord's root, 1 is an octave up. Drums: higher numbers are louder.
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const CHORDS = { D: [0, 4, 7], Em: [2, 5, 9], G: [5, 9, 12], A: [7, 11, 14], Bm: [9, 12, 16] };    // half steps above D
  const TEMPO = 132, BASS = '0.1.0.1.0.1.0.1.', KICK = '5.......5.5.....', SNARE = '....5.......5...', HAT = '2.4.2.4.2.4.2.4.';
  const SONG = [                                                // [chord, or two that split the bar; melody]
    ['D', ''], ['G', ''], ['Bm', ''], ['A', ''],
    ['D', 'h--e--h-j--h--j-'], ['D', 'l---j---h---....'], ['G', 'f--d--f-h--f--h-'], ['A', 'i---g---e---....'],
    ['D', 'h--e--h-j--h--j-'], ['Bm', 'm---l-j-h---j---'], ['G A', 'k-j-i-h-i-j-k-i-'], ['D', 'h-----h-h---....'],
    ['Bm', 'j---f---j-i-h-i-'], ['G', 'h---d---h-g-f-g-'], ['D', 'e---h---j---l---'], ['A', 'i-----j-i-g-e---'],
    ['Bm', 'j---f---j-i-h-i-'], ['G', 'k---h---k-j-i-j-'], ['Em', 'i-k-m-k-i-k-m---'], ['A', 'l--l--l-g-h-i-g-'],
  ];
  const pitch = half => 146.83 * 2 ** (half / 12);
  let wanted = false, timer = 0, bus = null, pulse = null, step = 0, nextAt = 0;

  function playStep(n, at, len) {                               // len: seconds in one step
    const bar = Math.floor(n / 16) % SONG.length, i = n % 16, [names, tune] = SONG[bar], split = names.split(' ');
    const chord = CHORDS[split[i >= 8 ? split.length - 1 : 0]], low = chord[0] > 6 ? chord[0] - 12 : chord[0], key = tune[i];
    if (key >= 'a') {
      let held = 1; while (tune[i + held] === '-') held++;
      const k = key.charCodeAt(0) - 97, hz = pitch(12 + Math.floor(k / 7) * 12 + MAJOR[k % 7]), t = held * len;
      tone(at, hz, t * 0.95, { type: pulse, vol: 0.2, hold: t * 0.45 });
      tone(at + len * 1.5, hz, t * 0.8, { type: pulse, vol: 0.045 });                          // a quiet echo
    }
    if (BASS[i] !== '.') tone(at, pitch(low + BASS[i] * 12), len * 1.8, { type: 'triangle', vol: 0.34, hold: len * 0.8 });
    tone(at, pitch(24 + chord[[0, 1, 2, 1][i % 4]]), len * 0.9, { type: pulse, vol: tune ? 0.03 : 0.07 });                 // sparkle
    const fill = bar % 4 === 3 && i > 12;                       // a short roll into the next four bars
    if (KICK[i] > 0) thump(at, 150, KICK[i] * 0.1, 0.13);
    if (SNARE[i] > 0 || fill) noise(at, 0.11, { freq: 1900, q: 0.6, vol: (+SNARE[i] || 3) * 0.06 });
    if (HAT[i] > 0) noise(at, 0.03, { type: 'highpass', freq: 7000, vol: HAT[i] * 0.027 });
  }
  // Runs a few times a second and lines up the next half second of notes.
  function keepPlaying() {
    if (!ac || ac.state !== 'running') return;
    const now = ac.currentTime;
    if (!bus) {
      bus = ac.createGain(); bus.gain.value = MUSIC; bus.connect(tunes);
      step = 0; nextAt = now + 0.4;                             // a beat of quiet, so starting a drive with your first tap plays no music
      if (!pulse) {                                             // the thin, buzzy wave of old consoles
        const sines = new Float32Array(24), flat = new Float32Array(24);
        for (let h = 1; h < 24; h++) sines[h] = Math.sin(h * Math.PI / 4) / h;
        pulse = ac.createPeriodicWave(sines, flat);
      }
    }
    if (nextAt < now) nextAt = now + 0.05;
    dest = bus;
    for (const len = 15 / TEMPO; nextAt < now + 0.5; nextAt += len) playStep(step++, nextAt - now, len);
    dest = fx;
  }
  function music(on) {
    wanted = on;
    if (on && !muted) { if (!timer) timer = setInterval(keepPlaying, 120); return; }
    clearInterval(timer); timer = 0;
    if (!bus) return;
    const old = bus; bus = null;
    old.gain.setTargetAtTime(0, ac.currentTime, 0.06);          // a quick fade
    setTimeout(() => old.disconnect(), 1500);
  }

  // Where the tune is right now, counted in beats, so the menu can dance to it. Null when no music is playing.
  function beat() {
    if (!bus || ac.state !== 'running' || !step) return null;
    return Math.max(0, (step - (nextAt - ac.currentTime + (ac.outputLatency || 0)) / (15 / TEMPO)) / 4);
  }

  root.Sound = {
    TEMPO, beat,
    music,                                                      // on in the menus, off in a drive
    // Browsers only allow sound after a tap, so this runs on every tap until sound is on.
    unlock() {
      if (muted) return;
      if (!ac) open();
      if (ac && ac.state !== 'running') ac.resume().catch(() => {});
    },
    play(name, ...args) { if (ac && !muted && !root.document.hidden) SOUNDS[name](...args); },
    mute(on) { muted = on; music(wanted); if (ac) out.gain.setTargetAtTime(on ? 0 : VOLUME, ac.currentTime, 0.015); },
    volume(kind, v) { level[kind] = v; if (ac) (kind === 'fx' ? fx : tunes).gain.setTargetAtTime(loud(v), ac.currentTime, 0.015); },   // kind: 'music' or 'fx'
    pause(on) { if (ac) (on ? ac.suspend() : ac.resume()).catch(() => {}); },
  };
})(window);
