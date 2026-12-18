# 📚 Paper Quest

A static web app that connects to your Zotero library and turns reading papers into a game. It tracks streaks, XP, levels, badges, and what you read each week, month and year. It also helps you pick papers from your backlog.

![Dashboard](docs/screenshot-dashboard.png)

There is no backend. The app runs in your browser and talks directly to `api.zotero.org`.

## How it works

- **Finishing a paper:** press **✓ Mark read** on the site (Backlog, Paper of the day, or the dice roll), and the site adds the `read` tag to the item in Zotero. Or tag it `read` in Zotero yourself. You can change the tag, or use several, in Settings. Misclicked? Use **Undo** on the toast, or **Unmark** on the Log page.
- **Annotations:** highlights and notes in Zotero's PDF reader count as reading activity. They keep your streak alive and earn XP.
- **Read dates:** Zotero has no "date read" field. Papers you mark on the site are dated at that moment. For papers you tag in Zotero yourself, the first time a sync sees a newly tagged paper, the app stamps it with that item's modification time and stores the date in your browser (IndexedDB). Editing the item later does not move the date.
  - Papers that were already tagged before your first sync get an approximate date (shown with ≈). It comes from their last edit or last annotation, whichever is earlier.
  - You can correct any date on the **Log** page.
  - To move your history to another browser, use **Settings → Export / Import progress**.

- **Several libraries:** sync your own library and any of your Zotero groups together. In Settings, press **Test connection & find libraries** and tick the ones to include. Stats, streaks and the backlog combine them. A paper that's in more than one library (matched by DOI, or else by title and year) counts once, and its row shows which libraries hold it.

### XP and streaks

| Action | XP |
|---|---|
| Finish a paper | 100 |
| Length bonus | +1 per page over 10 (max +100) |
| Backlog bonus | +25 if the paper waited more than 30 days, +50 if more than 180 days |
| Highlight or note | 5 each (max 50 per paper per day) |

- Every 7 active days in a row earn a ❄️ streak freeze (you can bank up to 2). A freeze automatically covers one missed day.
- Levels follow the curve `100·n^1.5`.
- There are 27 badges, listed in `src/model/badges.ts`.

## Install as a desktop app

Paper Quest is an installable web app (PWA). In Chrome or Edge, open the site and click **⬇ Install app** in the header, or the install icon at the right of the address bar. It then gets its own window, a dock/taskbar icon, and shortcuts to Backlog, Stats and Badges (right-click the icon). It opens offline too, showing your last-synced data.

## Setup

1. Go to <https://www.zotero.org/settings/keys>. Note your **user ID** and create a private key with **Allow library access** and **Allow write access**. For a group library, also set **Default group permissions** to **Read/Write**. Write access is needed for **Mark read**; the site only ever adds or removes your read tag. A read-only key still works, but the Mark read buttons are disabled.
2. Open the app, paste the user ID and key, press **Test connection & find libraries**, tick your library and any groups, then press **Save & sync**.

Your key stays in your browser's `localStorage`.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (game rules, stats, sync against a mocked Zotero API)
npm run build    # static site in dist/
```

## Deploy

`dist/` is a plain static site. It uses relative paths and hash routing, so it works from any subpath.

- **GitHub Pages:**
  1. Push to `main`.
  2. Set **Settings → Pages → Source** to **GitHub Actions**.
  3. The included workflow tests, builds and deploys.
- **Netlify / Cloudflare Pages:** set the build command to `npm run build` and the output directory to `dist`.

A **demo mode** with generated data lets you try the app without a Zotero account.
