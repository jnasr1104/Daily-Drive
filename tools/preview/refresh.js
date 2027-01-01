// Keeps an open page on the newest version. Checks version.json every minute, and when you come back to the tab.
// On the home screen it reloads by itself. During a drive it shows a button, so it never interrupts a play.
{
  const mine = new URL(document.currentScript.src).searchParams.get('v');
  const sheet = document.getElementById('sheet');
  const broken = !sheet.innerHTML;               // opened mid-update with a mix of old and new files, so the game never started
  const button = document.createElement('button');
  button.id = 'newversion'; button.type = 'button'; button.hidden = true;
  button.textContent = 'New version ready. Tap to load it';
  button.onclick = () => location.reload();
  document.getElementById('stage').append(button);

  // Reload by itself only once per version, so a slow server can't cause endless reloads.
  const tried = v => {
    try {
      if (sessionStorage.getItem('preview.tried') === v) return true;
      sessionStorage.setItem('preview.tried', v); return false;
    } catch { return true; }
  };
  let latest = mine, offered = false;
  const show = () => {
    if (latest === mine) return;
    if (!offered && (broken || document.getElementById('go'))) { offered = tried(latest); if (!offered) return location.reload(); }
    button.hidden = !sheet.innerHTML && !broken;            // an empty sheet means a play is running
  };
  const check = async () => {
    if (document.hidden) return;
    try { latest = (await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json()).version || mine; } catch { /* offline: try again later */ }
    show();
  };
  setInterval(check, broken ? 5000 : 60000);
  if (broken) check();
  document.addEventListener('visibilitychange', check);
  const watcher = new MutationObserver(show); watcher.observe(sheet, { childList: true });
}
