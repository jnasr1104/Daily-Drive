// Builds the hosted preview: the game exactly as it is on main, plus a "what changed" feed
// taken from git history.
//   git fetch --prune origin && node tools/preview/build.js <output folder>
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const out = process.argv[2];
if (!out) { console.error('Usage: node tools/preview/build.js <output folder>'); process.exit(1); }

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', cwd: __dirname, maxBuffer: 64e6 }).trim();
const MAIN = 'origin/main';
// index.html and every script and stylesheet it loads from this project.
const GAME = ['index.html', ...[...git('show', `${MAIN}:index.html`).matchAll(/(?:src|href)="([\w./-]+\.(?:js|css))"/g)].map(m => m[1])];

// Files copied as they are: the home screen icon and the app's name card.
const ASSETS = [...git('show', `${MAIN}:index.html`).matchAll(/href="([\w./-]+\.(?:png|json))"/g)].map(m => m[1]);

// ---------- change feed ----------
// Early commits saved under the name Claude, and who actually pushed them.
const PUSHED_BY = {
  '0fbc1af818852224083712e227484f5c0b2f8317': 'joenasr',
  'f146ef29eb69a9cda20784cb7e122742a80d8202': 'joenasr',
};
const AREAS = [[/^sim\.js$/, 'Rules and difficulty'], [/^ui\.js$/, 'Screen and controls'], [/^sound\.js$/, 'Sound'], [/^rewards\.js$/, 'Rewards'], [/^(style\.css|index\.html|icon\.png|manifest\.json)$/, 'Look and layout'],
  [/^(tools|\.github|\.claude)\//, 'Project tools'], [/\.md$/, 'Docs']];
const area = f => (AREAS.find(([re]) => re.test(f)) || [0, 'Other files'])[1];

const list = (...args) => git(...args).split('\n').filter(Boolean);
function commits(branch, ...range) {
  return list('log', '--no-merges', '--topo-order', '--format=%H', ...range).map(sha => {
    const [who, when, title, body] = git('show', '-s', '--format=%an%x00%cI%x00%s%x00%b', sha).split('\0');
    const files = list('show', '--format=', '--name-only', sha);
    return {
      sha, who: PUSHED_BY[sha] || who, when, title, branch, files, areas: [...new Set(files.map(area))],
      note: body.split('\n').filter(l => !/^(co-authored-by|claude-session|signed-off-by|version):/i.test(l)).join('\n').trim()
        .replace(/([^\n])\n(?![\n*-])/g, '$1 '),                        // undo hard line wraps
    };
  });
}
// A branch whose merge would leave main unchanged has already landed (for example by squash merge).
function landed(ref) {
  try { return git('merge-tree', '--write-tree', MAIN, ref) === git('rev-parse', MAIN + '^{tree}'); } catch { return false; }
}

// Version numbers, major.minor.patch. Every update to main gets the next one, starting at 0.1.0:
//   minor goes up when the game itself changes,
//   patch goes up for a fix (every title starts with "Fix") or when only tools or docs change.
// To choose one yourself, such as 1.0.0, put a line "Version: 1.0.0" in the commit message.
const NOT_GAME = /^(tools|\.github|\.claude)\/|\.md$|^\.gitignore$/;
const feed = [];
let number = null, landedAt = 0, step = 0;
for (const update of list('log', '--first-parent', '--reverse', '--format=%H', MAIN)) {
  const [before] = git('show', '-s', '--format=%P', update).split(' ');
  const range = before ? [`${before}..${update}`] : [update], landedNow = commits(null, ...range);
  if (!landedNow.length) continue;
  const chosen = git('log', '--format=%B', ...range).match(/^version:\s*(\d+)\.(\d+)\.(\d+)\s*$/im);
  const inGame = landedNow.some(c => c.files.some(f => !NOT_GAME.test(f))), fix = landedNow.every(c => /^fix/i.test(c.title));
  if (chosen) number = chosen.slice(1).map(Number);
  else if (!number) number = [0, 1, 0];
  else number = inGame && !fix ? [number[0], number[1] + 1, 0] : [number[0], number[1], number[2] + 1];
  landedAt = Math.max(landedAt, new Date(git('show', '-s', '--format=%cI', update))); step++;
  feed.push(...landedNow.map(c => ({ ...c, landedAt, step, version: number.join('.') })));
}
const known = new Set(feed.map(c => c.sha));
for (const ref of git('for-each-ref', '--format=%(refname)', 'refs/remotes/origin').split('\n')) {
  const name = ref.replace('refs/remotes/origin/', '');
  if (name === 'HEAD' || name === 'main' || landed(ref)) continue;
  for (const c of commits(name, `${MAIN}..${ref}`)) if (!known.has(c.sha)) { known.add(c.sha); feed.push(c); }
}
// Newest first, by when it reached main. Unmerged work goes by when it was written.
feed.sort((a, b) => new Date(b.landedAt || b.when) - new Date(a.landedAt || a.when) || (b.step || 0) - (a.step || 0));
for (const c of feed) { delete c.files; delete c.landedAt; delete c.step; }

// ---------- output ----------
fs.mkdirSync(out, { recursive: true });
for (const f of GAME) fs.writeFileSync(path.join(out, f), git('show', `${MAIN}:${f}`) + '\n');
for (const f of ASSETS) fs.writeFileSync(path.join(out, f), execFileSync('git', ['show', `${MAIN}:${f}`], { cwd: __dirname }));
for (const f of ['panel.css', 'panel.js', 'refresh.js']) fs.copyFileSync(path.join(__dirname, f), path.join(out, f));
fs.writeFileSync(path.join(out, 'changes.json'), JSON.stringify(feed, null, 1) + '\n');

const page = path.join(out, 'index.html'), html = fs.readFileSync(page, 'utf8');
if (!html.includes('</head>') || !html.includes('</body>')) throw new Error('index.html needs </head> and </body> for the panel to attach to');
// Each version gets its own file addresses, so browsers never mix old and new files.
const version = git('rev-parse', '--short=12', MAIN);
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ version }) + '\n');
fs.writeFileSync(page, html
  .replace('<html', () => `<html data-version="${number.join('.')}"`)          // the game's info screen shows this
  .replace('</head>', () => '<link rel="stylesheet" href="panel.css">\n</head>')
  .replace('</body>', () => '<script src="panel.js"></script>\n<script src="refresh.js"></script>\n</body>')
  .replace(/((?:src|href)="[\w-]+\.(?:js|css))"/g, `$1?v=${version}"`));
console.log(JSON.stringify({ main: git('rev-parse', MAIN), changes: feed.map(c => `${c.sha.slice(0, 7)} ${c.version || 'no version yet'} ${c.who}: ${c.title}${c.branch ? ` [${c.branch}]` : ''}`) }, null, 1));
