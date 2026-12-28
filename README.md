# VOR Tracker

Phone app for tracking fleet vehicles off road (VOR), why, and when they were fixed.
Works offline. All data stays on the phone.

**Never put real fleet data in this repository.** Backups and spreadsheets are git-ignored. Sample vehicles are made up.

## Install on iPhone
1. Open the app's web address in Safari.
2. Tap Share, then Add to Home Screen. Leave "Open as Web App" on.
3. Open it from the home screen once with signal. It then works offline.
4. Add real vehicles only in the installed app: Safari may keep separate data.

## Publishing
Pushing to `main` tests, builds and publishes to GitHub Pages. One-time setup:
Settings > Pages > Source > **GitHub Actions**.

## Code
- `src/domain`: dates, VOR rules, reports and backup format. No browser or database code.
- `src/data/storage.ts`: the only interface to the database. `idb.ts` implements it with IndexedDB.
- `src/data/actions.ts`: every change to the data.
- `src/ui`: screens.

When record shapes change, bump `DATA_VERSION` and add a step to `migrate` in `src/domain/backup.ts`. It upgrades both saved data and old backups. Database upgrades must only ever add.

## Commands
`npm run dev`, `npm test` (rules), `npm run e2e` (phone-sized browser), `npm run build`
