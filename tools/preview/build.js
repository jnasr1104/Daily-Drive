// Builds the hosted preview: the game exactly as it is on main, plus a "what changed" feed
// taken from git history.
//   git fetch --prune origin && node tools/preview/build.js <output folder>
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const out = process.argv[2];
if (!out) { console.error('Usage: node tools/preview/build.js <output folder>'); process.exit(1); }

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', cwd: __dirname, maxBuffer: 64e6 }).trim();
const MAIN = 'origin/main', REPO = 'https://github.com/jnasr1104/Daily-Drive';
// index.html and every script and stylesheet it loads from this project.
const GAME = ['index.html', ...[...git('show', `${MAIN}:index.html`).matchAll(/(?:src|href)="([\w./-]+\.(?:js|css))"/g)].map(m => m[1])];

// ---------- change feed ----------
// Early commits saved under the name Claude, and who actually pushed them.
const PUSHED_BY = {
  '0fbc1af818852224083712e227484f5c0b2f8317': 'joenasr',
  'f146ef29eb69a9cda20784cb7e122742a80d8202': 'joenasr',
};
const AREAS = [[/^sim\.js$/, 'Rules and difficulty'], [/^ui\.js$/, 'Screen and controls'], [/^sound\.js$/, 'Sound'], [/^(style\.css|index\.html)$/, 'Look and layout'],
  [/^(tools|\.github|\.claude)\//, 'Project tools'], [/\.md$/, 'Docs']];
const area = f => (AREAS.find(([re]) => re.test(f)) || [0, 'Other files'])[1];

function commits(range, branch) {
  const shas = git('log', '--no-merges', '--max-count=40', '--format=%H', range).split('\n').filter(Boolean);
  return shas.map(sha => {
    const [who, when, title, body] = git('show', '-s', '--format=%an%x00%cI%x00%s%x00%b', sha).split('\0');
    const files = git('show', '--format=', '--name-only', sha).split('\n').filter(Boolean);
    return {
      sha, who: PUSHED_BY[sha] || who, when, title, branch, url: `${REPO}/commit/${sha}`, areas: [...new Set(files.map(area))],
      note: body.split('\n').filter(l => !/^(co-authored-by|claude-session|signed-off-by):/i.test(l)).join('\n').trim()
        .replace(/([^\n])\n(?![\n*-])/g, '$1 '),                        // undo hard line wraps
    };
  });
}
// A branch whose merge would leave main unchanged has already landed (for example by squash merge).
function landed(ref) {
  try { return git('merge-tree', '--write-tree', MAIN, ref) === git('rev-parse', MAIN + '^{tree}'); } catch { return false; }
}
const feed = commits(MAIN, null), known = new Set(feed.map(c => c.sha));
for (const ref of git('for-each-ref', '--format=%(refname)', 'refs/remotes/origin').split('\n')) {
  const name = ref.replace('refs/remotes/origin/', '');
  if (name === 'HEAD' || name === 'main' || landed(ref)) continue;
  for (const c of commits(`${MAIN}..${ref}`, name)) if (!known.has(c.sha)) { known.add(c.sha); feed.push(c); }
}
feed.sort((a, b) => new Date(b.when) - new Date(a.when));

// ---------- output ----------
fs.mkdirSync(out, { recursive: true });
for (const f of GAME) fs.writeFileSync(path.join(out, f), git('show', `${MAIN}:${f}`) + '\n');
for (const f of ['panel.css', 'panel.js', 'refresh.js']) fs.copyFileSync(path.join(__dirname, f), path.join(out, f));
fs.writeFileSync(path.join(out, 'changes.json'), JSON.stringify(feed, null, 1) + '\n');

const page = path.join(out, 'index.html'), html = fs.readFileSync(page, 'utf8');
if (!html.includes('</head>') || !html.includes('</body>')) throw new Error('index.html needs </head> and </body> for the panel to attach to');
// Each version gets its own file addresses, so browsers never mix old and new files.
const version = git('rev-parse', '--short=12', MAIN);
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ version }) + '\n');
fs.writeFileSync(page, html
  .replace('</head>', () => '<link rel="stylesheet" href="panel.css">\n</head>')
  .replace('</body>', () => '<script src="panel.js"></script>\n<script src="refresh.js"></script>\n</body>')
  .replace(/((?:src|href)="[\w-]+\.(?:js|css))"/g, `$1?v=${version}"`));
console.log(JSON.stringify({ main: git('rev-parse', MAIN), changes: feed.map(c => `${c.sha.slice(0, 7)} ${c.who}: ${c.title}${c.branch ? ` [${c.branch}]` : ''}`) }, null, 1));
