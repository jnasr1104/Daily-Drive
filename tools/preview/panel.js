// The "what changed" panel in the hosted preview. Reads changes.json, written by build.js.
(async () => {
  const KEY = 'preview.seen';
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  const ago = iso => {
    const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 6e4));
    if (m < 60) return m + ' min ago';
    if (m < 1440) return Math.round(m / 60) + ' hr ago';
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  let feed;
  try { feed = await (await fetch('changes.json', { cache: 'no-cache' })).json(); } catch { return; }   // the game still works without the panel
  if (!feed.length) return;

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(feed.map(c => c.sha))); } catch { /* nothing to remember */ } };
  let seen = null;
  try { seen = JSON.parse(localStorage.getItem(KEY)); } catch { /* treat as a first visit */ }
  if (!Array.isArray(seen)) { seen = feed.map(c => c.sha); save(); }              // first visit: nothing counts as new
  const fresh = feed.filter(c => !seen.includes(c.sha));

  const news = el('aside'); news.id = 'news'; news.setAttribute('aria-label', 'What changed');
  const bar = el('button'), line = el('span'), toggle = el('b', 'Changes'); bar.id = 'newsbar'; bar.type = 'button';
  bar.append(line, toggle);
  const list = el('div'); list.id = 'newslist';
  const read = el('button', 'Mark all as read'); read.type = 'button';
  const summary = el('p'), ol = el('ol');

  const state = () => {
    const n = news.classList.contains('fresh') ? fresh.length : 0, top = n ? fresh[0] : feed[0];
    line.textContent = (n ? n + ' new: ' : 'Latest: ') + top.title + ', by ' + top.who;
    summary.textContent = n ? n + (n === 1 ? ' change' : ' changes') + ' since you last checked' : 'You are up to date';
  };
  news.classList.toggle('fresh', fresh.length > 0);
  state();

  for (const c of feed) {
    const li = el('li', '', fresh.includes(c) ? 'new' : ''), link = el('a', 'See it or comment on GitHub');
    link.href = c.url; link.target = '_blank'; link.rel = 'noopener';
    if (c.version) li.append(el('b', 'Version ' + c.version));
    li.append(el('h3', c.title), el('p', c.who + ', ' + ago(c.when) + '\n' + (c.branch ? 'Not in the game yet, on branch ' + c.branch : 'In the game now')));
    if (c.note) li.append(el('p', c.note));
    if (c.areas.length) li.append(el('p', 'Touches: ' + c.areas.join(', ')));
    li.append(link); ol.append(li);
  }
  list.append(el('h2', 'What changed'), summary, read, ol);
  news.append(bar, list); document.body.append(news);

  bar.setAttribute('aria-expanded', 'false');
  bar.onclick = () => {
    const open = news.classList.toggle('open');
    bar.setAttribute('aria-expanded', open); toggle.textContent = open ? 'Close' : 'Changes';
  };
  read.onclick = () => { save(); news.classList.remove('fresh'); for (const li of ol.children) li.className = ''; state(); };
})();
