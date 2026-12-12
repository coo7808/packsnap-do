# PackSnap DO — Beginner Setup Guide (100% Free Tier)

This guide walks you step-by-step through setting up **PackSnap DO** with zero monthly server costs using:
- **Google AI Studio** (Free Gemini API Key for `gemini-3.8-flash`)
- **Google Drive & Google Sheets + Google Apps Script** (Free shared warehouse database & photo archive)
- **Cloudflare Pages** (Free PWA hosting with HTTPS)

---

## Step 1: Get Your Free Gemini API Key

1. Open [Google AI Studio](https://aistudio.google.com/) and sign in with your Google account.
2. Click **Get API key** in the left sidebar (or top menu).
3. Click **Create API key** → choose **Create API key in new project** (or select an existing Google Cloud project).
4. Copy the generated key (starts with `AIzaSy...`) and save it somewhere safe for Step 4.

> **Tip:** The free tier of Gemini API is sufficient for daily warehouse DO & waybill scanning. Never commit your API key into code—each staff phone pastes it into the app's **Settings** screen.

---

## Step 2: Set Up Google Drive, Google Sheets & Apps Script Backend

### 2A. Create the Main Google Drive Folder
1. Open [Google Drive](https://drive.google.com/).
2. Click **+ New → New folder** and name it something clear, like `Warehouse Packing Photos`.
3. Open that new folder and look at the browser address bar:
   ```
   https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz
   ```
4. Copy the long ID at the end (`1AbCdEfGhIjKlMnOpQrStUvWxYz`). This is your **`DRIVE_FOLDER_ID`**.

### 2B. Create the Google Sheet
1. Open [Google Sheets](https://sheets.google.com/) and click **Blank spreadsheet**.
2. Name the spreadsheet `Warehouse Packing Orders`.
3. Look at the browser address bar:
   ```
   https://docs.google.com/spreadsheets/d/1XyZ987654321AbCdEfGhIjKlMn/edit
   ```
4. Copy the ID between `/d/` and `/edit` (`1XyZ987654321AbCdEfGhIjKlMn`). This is your **`SPREADSHEET_ID`**.
   *(You do not need to type column headers manually—the script creates the `Orders` tab and headers automatically on first run!)*

### 2C. Paste & Deploy `Code.gs`
1. Inside your Google Sheet, click **Extensions → Apps Script** in the top menu.
2. Delete any default `function myFunction() {}` code in the editor.
3. Open `google-apps-script/Code.gs` from this project, copy the entire file, and paste it into the Apps Script editor.
4. Near the top of `Code.gs`, replace the two placeholders with your IDs from Steps 2A and 2B:
   ```javascript
   var DRIVE_FOLDER_ID = 'YOUR_DRIVE_FOLDER_ID_HERE';
   var SPREADSHEET_ID  = 'YOUR_GOOGLE_SHEET_ID_HERE';
   ```
5. Click the **Save** icon (or press `Ctrl + S` / `Cmd + S`).
6. Click the blue **Deploy** button (top right) → **New deployment**.
7. Click the gear icon next to **Select type** → choose **Web app**.
8. Fill in the settings carefully:
   - **Description:** `Warehouse Packing API v1`
   - **Execute as:** `Me` *(your Google account)*
   - **Who has access:** `Anyone` *(required so staff phones can connect without Google OAuth prompts)*
9. Click **Deploy**.
10. Google will ask you to **Authorize access**:
    - Click **Authorize access** → select your Google account.
    - If you see *"Google hasn't verified this app"*, click **Advanced → Go to ... (unsafe) → Allow**.
11. Copy the **Web app URL** (it looks like `https://script.google.com/macros/s/AKfycb.../exec`). This is your **`GOOGLE_APPS_SCRIPT_URL`**.

> **Important:** Whenever you edit `Code.gs` in the future, you must click **Deploy → Manage deployments → Edit (pencil icon) → Version: New version → Deploy** for changes to go live.

---

## Step 3: Deploy the Web App for Free on Cloudflare Pages

You can deploy directly from GitHub/GitLab (recommended) or upload a local build.

### Option A: Deploy via GitHub + Cloudflare Pages (No Local Build Needed)
1. Push this repository to a GitHub or GitLab repository.
2. Log in to the [Cloudflare Dashboard](https://dash.cloudflare.com/) (free account).
3. Go to **Workers & Pages → Create → Pages → Connect to Git**.
4. Select your repository and configure the build settings:
   - **Framework preset:** `Vite` (or `None`)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
5. Click **Save and Deploy**.
6. In ~1 minute, Cloudflare gives you a free HTTPS URL like `https://your-app.pages.dev`.

### Option B: Build Locally & Upload (`dist/` folder)
If you have [Node.js LTS](https://nodejs.org/) installed locally:
```bash
npm install
npm run build
```
Then upload the generated `dist/` folder via **Workers & Pages → Create → Pages → Upload assets** in the Cloudflare Dashboard.

---

## Step 4: Set Up Staff Phones (iOS & Android PWA)

1. Open your `https://your-app.pages.dev` URL on each staff phone:
   - **Android Chrome:** Tap the menu (`⋮`) → **Add to Home screen** / **Install app**.
   - **iPhone Safari:** Tap the **Share** button (`□↑`) → **Add to Home Screen**.
2. Open the installed **PackSnap DO** app.
3. Tap **Setup Keys** (top-right button) to open **Settings**:
   - Paste your **`GEMINI_API_KEY`** (from Step 1).
   - Paste your **`GOOGLE_APPS_SCRIPT_URL`** (from Step 2C).
   - Tap **Test Link** to confirm it says *"Backend configured and ready."*
   - Tap **Save Settings**.

You are ready to pack!
- **Packing Staff** use **Tab 1 (New Packing)** to snap DO, items, and packed carton photos, verify quantities, and either save as `PENDING WAYBILL` or complete immediately.
- **Logistics Staff** use **Tab 2 (Pending Waybill)** to pick pending orders, snap the waybill, and share the verified summary + photos to your PIC on WhatsApp.
