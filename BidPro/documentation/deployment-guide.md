# Deployment Guide (no backend needed)

BidPro is static files only (`index.html`, `style.css`, `script.js`, `js/`, `assets/`), so any static host works.
Each visitor gets their own data in their own browser's Local Storage.

## Option 1 – GitHub Pages
1. Create a GitHub account and a **new public repository** named `BidPro` (do not add a README there).
2. In the project folder run:
   ```
   git init
   git add .
   git commit -m "Initial commit: BidPro bid management system"
   git branch -M main
   git remote add origin https://github.com/<your-username>/BidPro.git
   git push -u origin main
   ```
3. On GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`, folder `/ (root)` → Save**.
4. Wait 1–2 minutes. Your site is at `https://<your-username>.github.io/BidPro/`.
   All file links in the project are relative, so the sub-folder address works.

## Option 2 – Netlify
*Drag and drop:* sign up at netlify.com → **Add new site → Deploy manually** → drag the whole `BidPro` folder onto the page.
*From GitHub:* **Add new site → Import an existing project** → choose the repository → leave *Build command* empty and
set *Publish directory* to `.` (or leave empty) → **Deploy**. You can rename the site under *Site configuration*.

## Option 3 – Vercel
1. Sign up at vercel.com (GitHub login is easiest) → **Add New → Project** → import the `BidPro` repository.
2. **Framework Preset: Other**. Leave *Build Command* and *Output Directory* empty (or `.`). Click **Deploy**.
3. Your site is at `https://<project-name>.vercel.app`.

## After deploying – check
- Open the live link in a private window; sign in with the demo account.
- Open the browser console (F12) and confirm there are no red errors.
- Try a bid, a report download, dark mode and the mobile view.
- Put the live link in your README and submission form.

## Troubleshooting
- **404 page**: GitHub Pages not finished (wait) or Pages source not set to `main` / root.
- **Page loads but no styling**: file names are case-sensitive online. Keep `style.css`, `script.js` and the `js/` names exactly as they are.
- **Old version shows**: hard refresh with `Ctrl+Shift+R`.
- **Data differs between your computer and phone**: expected, because Local Storage belongs to each browser.
