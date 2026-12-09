# Internship Submission Checklist

## A. GitHub repository
- [ ] Create a new public repository `BidPro`.
- [ ] Upload the whole project (source, `assets/`, `js/`, `documentation/`, README).
- [ ] README opens correctly on GitHub and contains the live link (add it after deployment).
- [ ] Add your name/college in `documentation/project-report.md`.

**Suggested commit sequence** (run `git add <files>` then `git commit -m "<message>"`):
1. `chore: add project structure and README`
2. `feat: add design tokens, layout and responsive styles`
3. `feat: add data layer with Local Storage and demo data`
4. `feat: add bid validation, status calculation and history`
5. `feat: add login, registration and session handling`
6. `feat: add dashboard, place bid, bid listing and bid detail pages`
7. `feat: add bid tracking, notifications and bid history pages`
8. `feat: add auto-bid settings with loop protection`
9. `feat: add analytics charts and CSV/PDF reports`
10. `feat: add dark mode, live simulation, bid comparison and increment calculator`
11. `test: add testing checklist and fix issues found`
12. `docs: add project report, demo script and deployment guide`

(If you already have one commit, that is fine; just keep the messages clear.)

## B. Screenshots (use the demo account after *Reset demo data*; browser at 100% zoom)
Sample images from a test run are in `documentation/screenshots/`; take your own for submission.
- [ ] 1. Dashboard (`#/dashboard`)
- [ ] 2. Place Bid with an auction selected (`#/place-bid`)
- [ ] 3. Bid Listing (`#/bids`)
- [ ] 4. Bid Detail (click any row)
- [ ] 5. Bid History (`#/history`)
- [ ] 6. Analytics (`#/analytics`, scroll for a full-page capture)
- [ ] 7. Reports with a preview (`#/reports`)
- [ ] 8. Mobile view (DevTools `F12` → device toolbar `Ctrl+Shift+M` → e.g. iPhone 12) – dashboard and open menu
Tip: close the toast messages (✕) before capturing.

## C. Project report
- [ ] `documentation/project-report.md` (1–2 pages): fill in your details and rewrite "Challenges Faced" from your own experience.
- [ ] Export to PDF/Word if your organisation requires it (open in VS Code → Markdown preview → print to PDF, or paste into Word).

## D. Video demonstration (3–5 minutes)
- [ ] Practise with `documentation/video-demo-script.md`.
- [ ] Record with OBS Studio, Xbox Game Bar (`Win+G`), or QuickTime (Mac); record microphone audio.

## E. Live website
- [ ] Deploy using `documentation/deployment-guide.md` (GitHub Pages / Netlify / Vercel).
- [ ] Test the live link in a private window on a computer and a phone.

## F. YouTube upload
- [ ] Video length is 3–5 minutes and audio is clear.
- [ ] Title: `BidPro – Bid Management System | Web Development Internship Project`.
- [ ] Description: what it is, technologies, GitHub link, live link.
- [ ] Visibility: **Unlisted** or **Public** (not Private) unless your organisation says otherwise.
- [ ] Audience: "No, it's not made for kids".
- [ ] Open the link in a private window to confirm it plays.
- [ ] Paste the video link in the README and your submission form.

## Final check before submitting
- [ ] Site runs from a fresh clone; login works with the demo account.
- [ ] No red errors in the browser console (F12).
- [ ] You can explain the code: read `code-walkthrough.md` and `review-questions.md`.
