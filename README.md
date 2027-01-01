# Daily Drive (working title)

A retro pixel football game for phones. Everyone gets the same late-game drive each day and one try to score.

## Play it on your computer

With [Python](https://www.python.org/downloads/) installed, run this in the project folder:

    python -m http.server 8123

Then open http://localhost:8123 in a browser.

## What's in here

| File | What it does |
|---|---|
| `sim.js` | Rules, plays, defenses and difficulty. The `TUNE` block near the top holds the difficulty settings. |
| `ui.js` | Drawing, touch controls, menus and saving |
| `style.css`, `index.html` | Page layout and colors |
| `tools/balance.js` | Bots that play hundreds of drives to check difficulty: `node tools/balance.js` |
| `tools/matrix.js` | How each play does against each defense: `node tools/matrix.js` |

## Working together

1. Before you start: `git switch main`, then `git pull`
2. Make a branch: `git switch -c my-change`
3. Save your work: `git add -A`, then `git commit -m "What I changed"`
4. Send it up: `git push -u origin my-change`
5. Open a pull request on GitHub, let the other person look, then merge it
