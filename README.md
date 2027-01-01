# Second Brain — Personal Productivity Command Center

A full-stack personal command center built with **Angular 19** (standalone components, signals, lazy-loaded routes), **Supabase** (PostgreSQL + Auth + Row Level Security), **PWA**, and **Capacitor Android**.

## Modules Implemented
- **Dashboard**: Live stats, editable Daily Focus bar, Quick Capture shortcuts, Today's tasks with `Goal → Sub-goal` breadcrumbs, Active Goals, Upcoming Reminders, Recent Notes & Sketch thumbnails, and one-click sample data loader.
- **Goals → Sub-goals → Tasks**: Expandable goal detail view, automatic progress % rollups (Tasks → Sub-goals → Goal), celebratory completion banner, drag-and-drop & arrow reordering, task checklists, filters, search, and overdue highlighting.
- **Reminders**: Today / Upcoming / Overdue / Completed tabs, repeat rules (`none/daily/weekly/monthly`), snooze (`+1h` / `Tomorrow`), in-app notification center + toasts, Web Notifications API, and Capacitor Local Notifications for Android.
- **Projects**: Drag-and-drop Kanban board (`Inbox`, `Planned`, `In Progress`, `Done`), list toggle, archive/unarchive, and project detail view.
- **Habits**: Today check-ins, 7-day grid, live streak counter, completion %, and optional reminder times.
- **Notes + Drawable Canvas**: Text, Drawing, and Mixed notes with Write/Draw tabs, HTML5 Canvas whiteboard (pen, highlighter, eraser, line, rectangle, circle, arrow, text box, undo/redo, zoom/pan, touch & stylus support), vector JSON storage, PNG thumbnails, and PNG export.
- **Areas**: Life/career domain grouping with linked goals, projects, tasks, and notes.
- **Calendar**: Weekly & monthly grid displaying tasks, reminders, and goal due dates with day drill-down & quick add.
- **Job Search Tracker**: Track applications, statuses, follow-ups (auto-creates reminder), weekly stats, and posting links.
- **Weekly Review**: Guided checklist, auto-counted job metrics, Top 3 outcomes, and saved review journal.
- **Global Search (`Ctrl+K`)**: Searches across goals, sub-goals, tasks, projects, notes, reminders, pages, and theme actions.
- **Settings**: Profile editor, dark/light theme toggle, notification permission status, Load/Delete sample data, and JSON/CSV export.

---

## 1. Run Locally
```powershell
npm install
npm start
```
Open `http://localhost:4200`.

> When Supabase credentials are empty, you can click **Continue in Local Device Mode** on the login page to test every feature immediately using device `localStorage`. As soon as you add Supabase keys, authentication & RLS are strictly enforced.

---

## 2. Supabase Setup (Free Tier)
1. Create a free project at https://supabase.com.
2. Open **SQL Editor**, paste the entire contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run** (creates all 13 tables with Row Level Security enabled).
3. Copy the environment templates (gitignored so no keys are ever committed):
   ```powershell
   Copy-Item src/environments/environment.example.ts src/environments/environment.ts
   Copy-Item src/environments/environment.development.example.ts src/environments/environment.development.ts
   ```
4. Go to **Project Settings → API** and paste your **Project URL** and **Publishable / Anon Key** into both files (`src/environments/environment.ts` and `src/environments/environment.development.ts`).
5. **Lock to Your Personal Account Only**:
   - Sign up with your email once on `/auth/signup`.
   - Set `allowSignups: false` and `ownerEmail: 'your@email.com'` in both environment files and rebuild.
   - In Supabase Dashboard → **Authentication → Providers / Settings**, disable **"Allow new users to sign up"**.

---

## 3. Build Android APK (Capacitor 7)

The native Android project is already generated in `android/` (`com.secondbrain.app`, app name `Second Brain`, `@capacitor/local-notifications`, `@capacitor/splash-screen`, `@capacitor/status-bar`, and required notification permissions in `android/app/src/main/AndroidManifest.xml`).

### Prerequisites (Free)
Capacitor 7 compiles with **JDK 21** and **Android SDK API 35**:
1. Install JDK 21 (e.g., `winget install EclipseAdoptium.Temurin.21.JDK`) or install the latest **Android Studio** (includes bundled JBR 21).
2. In Android Studio → **SDK Manager**, install **Android 15 (API 35)** SDK Platform and Build-Tools 35.

### Build Debug APK & Install on Phone
```powershell
# 1. Build Angular production bundle & sync into Android project
npm run cap:sync

# 2. Open in Android Studio (easiest way to build & sign APK)
npm run cap:open
# Then: Build -> Build Bundle(s) / APK(s) -> Build APK(s)
```
Or build from CLI once `JAVA_HOME` (JDK 21) and `ANDROID_HOME` (with API 35) are set:
```powershell
cd android
.\gradlew.bat assembleDebug
# APK output: android\app\build\outputs\apk\debug\app-debug.apk

# Install onto USB-connected phone with USB Debugging enabled:
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

### Signed Release APK / AAB
In Android Studio: **Build → Generate Signed Bundle / APK → Android App Bundle (or APK)** → create a new keystore (keep it safely backed up!) → select **release** build variant.

---

## 4. Free Deployment (Netlify / Cloudflare Pages)
- **Build Command**: `npm run build`
- **Publish Directory**: `dist/second-brain/browser`
- **SPA Redirect Rule**: Already included at `public/_redirects` (`/* /index.html 200`).
- **PWA**: `public/manifest.webmanifest`, `public/icons/*.png`, and `ngsw-config.json` are wired automatically on production builds.
- **Environment Config**: Provide your local `src/environments/environment.ts` (copied from `environment.example.ts`) with your public `supabaseUrl` & **publishable/anon** key (never a `service_role` key) in your CI build environment before running `npm run build`.

---

## 5. Run Tests & Production Build
```powershell
npx tsc --noEmit
npm run build
npx ng test --watch=false --browsers=ChromeHeadless
```
