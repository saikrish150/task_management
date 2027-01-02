# Second Brain — Personal Productivity Command Center

A personal productivity command center built with **Angular 19** (standalone components, signals, lazy-loaded routes), **Supabase** (PostgreSQL + Auth + Row Level Security), **PWA**, and **Capacitor 7 Android**.

## Modules
- **Dashboard / Home**: Live overview stats, quick-add strip, grouped Tasks (`Overdue` → `Today` → `Upcoming`), inline subtasks, Goals donut & cards, Habits rail, Weekly Progress bars, Reminders timeline, and Recent Notes tiles.
- **Goals → Sub-goals → Tasks**: Automatic progress % rollups (Tasks → Sub-goals → Goal), completion banner, drag-and-drop & arrow reordering, priority badges, and cascade delete with cleanup.
- **Tasks**: Kanban board (`Inbox`, `Todo`, `Done`) and grouped list views, inline subtasks/checklists, due date/time reminder auto-sync, linked notes & sketches, filters, sorting, and search.
- **Reminders**: Tabs (`All`, `Today`, `Upcoming`, `Overdue`, `Done`), repeat rules (`none`, `daily`, `weekly`, `monthly`), cumulative snooze (`+1h`, `+2h`, `+1d`), Web Notifications API alerts, and native Android AlarmManager notifications with inline `+1h` / `+2h` / `+1d` / `Done` shade actions, 3-hour overdue repeats, and boot/time-change rescheduling.
- **Projects**: Drag-and-drop Kanban board and table list view, archive/restore (preserved on edit), progress %, and detail page.
- **Habits**: Weekly progress ring, 7-day check-in grid, streaks, custom icons/colors/frequencies, goal linking, and daily `reminder_time` notifications.
- **Notes + Drawable Canvas**: Text, Drawing, and Mixed notes with HTML5 Canvas whiteboard (pen, highlighter, eraser, shapes, arrow, text box, undo/redo, zoom/pan, touch & stylus support), compressed JPEG thumbnails, PNG export, and tag chips.
- **Areas**: Life/career domains linking goals, projects, tasks, and notes.
- **Calendar**: Month & week views (dynamic 35/42-cell grid), timezone-accurate reminders, and quick-add task + optional reminder.
- **Job Search & Weekly Review** (`/jobs`, `/review`): Direct routes for tracking applications, follow-up reminder sync, and weekly reflections (omitted from default sidebar nav by design).
- **Global Search (`Ctrl+K`) & Settings**: Keyboard search palette, profile display name, dark (gold-black) / light (ivory-gold) theme toggle, notification permission status, Load/Delete sample data (confirmed), and JSON/CSV export.

---

## 1. Local Development
```powershell
npm install
npm start
```
Open `http://localhost:4200`.

> When Supabase credentials are empty, click **Continue in Local Device Mode** on `/auth/login` to store data in `localStorage`. When Supabase credentials are configured, auth and RLS are strictly enforced and Local Device Mode is disabled.

---

## 2. Supabase Setup
1. Create a Supabase project at https://supabase.com.
2. In **SQL Editor**, run the entire [`supabase/schema.sql`](supabase/schema.sql) (creates all 13 tables with `FORCE ROW LEVEL SECURITY`, triggers, and `security_invoker` progress views).
3. Copy the gitignored environment templates:
   ```powershell
   Copy-Item src/environments/environment.example.ts src/environments/environment.ts
   Copy-Item src/environments/environment.development.example.ts src/environments/environment.development.ts
   ```
4. Paste your **Project URL** and **Publishable / Anon Key** (never a `service_role` key) into both files.
5. **Single-owner lock**: Sign up once on `/auth/signup`, then set `allowSignups: false` and `ownerEmail: 'your@email.com'` in both environment files and disable **"Allow new users to sign up"** in Supabase Dashboard → **Authentication → Providers / Settings**.

---

## 3. Deploy Web App (Netlify / Cloudflare Pages)

Both platforms read the SPA fallback and security/caching headers already committed in this repo:
- [`netlify.toml`](netlify.toml) — build command & SPA redirect
- [`public/_redirects`](public/_redirects) — `/* /index.html 200`
- [`public/_headers`](public/_headers) — security headers + `no-cache` for app shell/SW + immutable caching for icons & hashed bundles
- PWA service worker: [`ngsw-config.json`](ngsw-config.json) + `public/manifest.webmanifest`

### Build Settings (Netlify & Cloudflare Pages)
- **Build command**: `npm run build`
- **Publish / Output directory**: `dist/second-brain/browser`
- **Environment config**: Generate `src/environments/environment.ts` from `environment.example.ts` in your CI build step using your public Supabase URL and publishable/anon key before running `npm run build`.

### PWA Install
After deploying over HTTPS, open the site in Chrome/Edge (desktop or mobile) or Safari (iOS) and choose **Install App** / **Add to Home Screen**.

---

## 4. Build Android APK / AAB (Capacitor 7)

### Prerequisites
- **JDK 21** (e.g., Eclipse Temurin 21 or Android Studio bundled JBR)
- **Android SDK API 35** + Build-Tools 35

### Sync & Build Debug APK
```powershell
npm run cap:sync
cd android
.\gradlew.bat assembleDebug --no-daemon
# Output: android\app\build\outputs\apk\debug\app-debug.apk

adb install -r app\build\outputs\apk\debug\app-debug.apk
```
Or open in Android Studio with `npm run cap:open`.

### Signed Release APK / AAB (CLI)
`android/app/build.gradle` automatically configures release signing when the gitignored `android/keystore.properties` file exists (and falls back cleanly to unsigned builds when absent).

1. Generate a keystore and keep a safe offline backup (never commit it):
   ```powershell
   keytool -genkeypair -v -keystore android/release.keystore -alias second-brain -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Copy the template and fill in passwords:
   ```powershell
   Copy-Item android/keystore.properties.example android/keystore.properties
   ```
3. Sync and build release APK or Play Store AAB:
   ```powershell
   npm run cap:sync
   cd android
   .\gradlew.bat assembleRelease --no-daemon
   # APK output: android\app\build\outputs\apk\release\app-release.apk

   .\gradlew.bat bundleRelease --no-daemon
   # AAB output: android\app\build\outputs\bundle\release\app-release.aab
   ```

---

## 5. Verification Commands
```powershell
npx tsc --noEmit
npm run build
npx ng test --watch=false --browsers=ChromeHeadless
```
