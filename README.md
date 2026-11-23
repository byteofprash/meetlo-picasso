# Meetlo Picasso

A Chrome extension for drawing on any web page while you present. It draws inside the page, so it shows up when you share just one Chrome window in Zoom, Meet or Teams.

| Folder | What it is |
| --- | --- |
| `extension/` | The Chrome extension (Manifest V3). Load unpacked from `chrome://extensions`, or zip this folder for the Chrome Web Store. |
| `site/` | The landing page and privacy policy for byteofprash.com. Plain static HTML, no build step. |
| `store-assets/` | Chrome Web Store graphics (icon, 5 screenshots, promo tiles) and a copy of the privacy policy. |

## Extension

Permissions: `activeTab`, `scripting`, `storage`. No host access, no content scripts, no remote code. It collects nothing. See `extension/README.md` for tools, keys and the shortcut (default Alt+Shift+D, changeable at `chrome://extensions/shortcuts`).

To publish an update: bump `version` in `extension/manifest.json`, zip the contents of `extension/` and upload it in the Chrome Web Store dashboard.

## Website

`site/index.html` is the landing page, `site/privacy/index.html` is the privacy policy (URL: `/privacy/`). See `DEPLOY.md` for deployment notes.
