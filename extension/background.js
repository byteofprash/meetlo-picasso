// Meetlo Picasso - service worker.
// The drawing script is injected on demand, so it only runs on a page once you
// click the icon or use the Chrome shortcut.

const CONTENT_FILE = 'content.js';

async function toggle(tab) {
  if (!tab || tab.id == null) return;
  const send = () => chrome.tabs.sendMessage(tab.id, { type: 'page-ink:toggle' }, { frameId: 0 });

  // Already injected on this page? Just toggle.
  try {
    await send();
    return;
  } catch (_) {
    /* not injected yet */
  }

  try {
    // A fresh injection opens drawing mode by itself, so no toggle message is needed.
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: [CONTENT_FILE] });
  } catch (_) {
    // chrome:// pages, the Web Store, etc. cannot be scripted.
    flashUnavailable(tab.id);
  }
}

function flashUnavailable(tabId) {
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#d93025' });
  chrome.action.setBadgeText({ tabId, text: 'N/A' });
  setTimeout(() => chrome.action.setBadgeText({ tabId, text: '' }), 2000);
}

chrome.action.onClicked.addListener(toggle);

// Keyboard shortcut (Chrome's own; change it at chrome://extensions/shortcuts).
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-drawing') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  toggle(tab);
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'page-ink:options') chrome.runtime.openOptionsPage();
});
