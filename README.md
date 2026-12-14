# Attendance (נוכחות) – Climbing

A small attendance app (Hebrew UI) with weekly groups and attendance history.
It runs in the browser and can be added to an iPhone home screen, where it opens full-screen like a regular app.

**App link:** https://okabidor.github.io/attendance-climbing/

---

## Install on iPhone (Safari)

1. Open **Safari** on the iPhone. It has to be Safari: other browsers on older iOS versions can't add web apps to the home screen.
2. Go to **https://okabidor.github.io/attendance-climbing/**
3. Tap the **Share** button (the square with an arrow pointing up). It's at the bottom of the screen, or at the top on iPad.
4. Scroll down and tap **Add to Home Screen** (בעברית: **הוספה למסך הבית**).
   If you don't see it, scroll to the bottom of the list, tap **Edit Actions…**, and add it.
5. Keep the name **נוכחות** or change it, then tap **Add**.
6. The app icon now appears on the home screen. Open it from there and it runs full-screen, without the Safari address bar.

### Good to know

- **Data stays on the phone.** Groups, people and attendance are saved in the browser storage of that device only. Nothing is uploaded to a server, so another phone won't see the same data.
- **The home-screen app and Safari keep separate data.** Always open the app from the home-screen icon, not from a Safari tab, or you'll be looking at a different (empty) copy.
- **Deleting the icon deletes the data.** Removing the app from the home screen, or clearing Safari website data (Settings → Safari → Clear History and Website Data), erases everything saved in it.
- **Works offline.** After the first time it's opened online, the app also opens without internet.
- **Updates are automatic.** When a new version is pushed to `main`, the app picks it up the next time it's opened while online. If it still shows the old version, close it fully (swipe it away in the app switcher) and open it again.

---

## Install on Android

Open the app link in **Chrome** → tap the **⋮** menu → **Add to Home screen** / **Install app**.
An APK can also be built with `npm run android:apk` (requires Android SDK / JDK).

---

## Publishing (one-time setup on GitHub)

The site is deployed to GitHub Pages by the workflow in `.github/workflows/pages.yml` on every push to `main`.

1. On GitHub, open the repository → **Settings** → **Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` (or run the workflow from the **Actions** tab → *Deploy to GitHub Pages* → **Run workflow**).
4. When the run finishes, the app is live at the link above.

GitHub Pages on a free account only works for **public** repositories.

---

## Issue reports

The manager screen has a **דיווח על תקלה** form. Reports are emailed from the developer's Gmail
by a small Google Apps Script, so no Google credentials live in the app.

1. Go to [script.google.com](https://script.google.com) → **New project**, and paste in `scripts/issue-report.gs`.
2. **Deploy → New deployment** → type **Web app**, *Execute as* **Me**, *Who has access* **Anyone** → **Deploy**,
   then allow the permission to send email as you.
3. Copy the web app URL (ends in `/exec`) into `ISSUE_ENDPOINT` at the top of `src/App.jsx`, and push.

Reports arrive at the Google account that deployed the script. The app allows one report per device
every 24 hours, and the script caps the total at `DAILY_LIMIT` (10) emails a day.

**Updating the script** after changing `scripts/issue-report.gs`: paste the new code into the project and save,
then **Deploy → Manage deployments** → the pencil (**Edit**) → *Version* **New version** → **Deploy**.
This keeps the same `/exec` URL, so `ISSUE_ENDPOINT` doesn't change. Don't use **New deployment** for
updates: it creates a different URL, and the app keeps calling the old one, still running the old code.

---

## Development

```bash
npm install
npm run dev        # dev server, also reachable from a phone on the same Wi-Fi
npm run build      # production build into dist/
npm run preview    # serve the built dist/ locally
```
