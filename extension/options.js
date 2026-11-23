// Meetlo Picasso - settings page. Shows the shortcut Chrome has assigned and links to Chrome's shortcut page.
(() => {
  'use strict';
  const caps = document.getElementById('caps');

  function render(shortcut) {
    caps.textContent = '';
    if (!shortcut) {
      const s = document.createElement('span');
      s.className = 'none';
      s.textContent = 'No shortcut set. Drawing starts from the toolbar icon only.';
      caps.appendChild(s);
      return;
    }
    shortcut.split('+').forEach((label, i) => {
      if (i) {
        const plus = document.createElement('span');
        plus.className = 'plus';
        plus.textContent = '+';
        caps.appendChild(plus);
      }
      const k = document.createElement('kbd');
      k.textContent = label.trim();
      caps.appendChild(k);
    });
  }

  async function refresh() {
    try {
      const cmds = await chrome.commands.getAll();
      const c = cmds.find((x) => x.name === 'toggle-drawing');
      render(c && c.shortcut);
    } catch (_) {
      render(null);
    }
  }

  document.getElementById('chrome-shortcuts').addEventListener('click', () => {
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  });

  refresh();
  window.addEventListener('focus', refresh); // pick up a change made on the shortcuts page
})();
