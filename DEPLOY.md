# Deploying the website (notes for Claude or whoever deploys)

Deploy the contents of `site/` as a static site. Nothing needs building.

Target: byteofprash.com, under a path such as `/meetlo-picasso/` (or a subdomain). Pick the path used by the existing site setup. All links in the pages are relative (`assets/...`, `privacy/`), so they work from any folder. The one absolute link is `https://byteofprash.com` in the footer.

Files to publish:
- `site/index.html` (landing page)
- `site/privacy/index.html` (privacy policy, needs a real contact email)
- `site/assets/` (icon, favicon, demo.mp4, demo-poster.jpg, screenshots)

## Before going live

1. **Chrome Store link.** The two "Download from Chrome Store" buttons in `site/index.html` (search for `chromewebstore.google.com/search`) currently point at a store search page. Once Google approves the item, replace both with the listing URL (`https://chromewebstore.google.com/detail/<name>/<id>`).
2. **Contact email.** In `site/privacy/index.html`, replace `YOUR-EMAIL@byteofprash.com` with the real address (the same one verified in the Chrome Web Store account settings). Also keep `store-assets/privacy-policy.html` in sync, or delete that copy.
3. Paste the final privacy URL into the Chrome Web Store "Privacy practices" tab.

## Do not change

- The privacy policy states the extension has no host permissions and collects nothing. Keep it accurate if the extension changes.
- The page design (dark purple background, yellow button) comes from the store assets; keep the button text "Download from Chrome Store".
