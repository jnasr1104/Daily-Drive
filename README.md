# Daily Drive (working title)

A retro pixel football game for phones. Everyone gets the same late-game drive each day and one try to score.

Play the latest version: https://jnasr1104.github.io/Daily-Drive/ (updates by itself a few minutes after each merge into `main`)

## Play it on your computer

With [Python](https://www.python.org/downloads/) installed, run this in the project folder:

    python -m http.server 8123

Then open http://localhost:8123 in a browser.

## What's in here

| File | What it does |
|---|---|
| `sim.js` | Rules, plays, defenses and difficulty. The `TUNE` block near the top holds the difficulty settings. |
| `ui.js` | Drawing, touch controls, menus and saving |
| `menu.js` | The main menu's stadium: crowd, lights and dancing players, all moving to the music |
| `rewards.js` | Coins, goals, and the shop's uniforms and fields, with their prices. Looks only, so the daily drive stays fair. |
| `sound.js` | Sound effects and menu music, all made in code. Loudness settings are at the top. |
| `style.css`, `index.html` | Page layout and colors |
| `manifest.json`, `icon.png` | Name and icon when the game is added to a phone's home screen |
| `tools/balance.js` | Bots that play hundreds of drives to check difficulty: `node tools/balance.js` |
| `tools/preview/` | Builds the hosted preview: the game on `main` plus a list of what changed |
| `tools/matrix.js` | How each play does against each defense: `node tools/matrix.js` |

## Working together

1. Before you start: `git switch main`, then `git pull`
2. Make a branch: `git switch -c my-change`
3. Save your work: `git add -A`, then `git commit -m "What I changed"`
4. Send it up: `git push -u origin my-change`
5. Open a pull request on GitHub, let the other person look, then merge it

Open the pull request early, even if it isn't finished, and start its title with "WIP:" until it is. That way the other person can see your progress.

- **Comment on code:** in the pull request's "Files changed" tab, click the + beside a line.
- **Ideas and bugs:** open an issue.
- **Hear about updates:** each update to `main` is posted to the "Change log" issue, which mentions the other person. For everything else, choose Watch, then "All Activity", at the top of the GitHub page.
