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
- **Staff 1** uses **Tab 1 (Check Items)**: snap the DO and the items, then tap **Match with AI → Next DO**. The AI checks in the background, so Staff 1 can snap the next DO straight away. Checked DOs appear at the top of the tab. Tap one that is all green to **Send to Waybill**. Sending is blocked while any item does not match: fix the packing and use **Add item photos & re-check**, or correct the packed qty if the AI miscounted.
  - Checked DOs that are not sent yet live only on that phone. Send them before closing the app.
- **Staff 2** uses **Tab 2 (Waybill & Send)**: tap an order (or tap **Combine** and tick several DO/SO of the same customer going in one parcel), optionally snap the outside of the sealed parcel, snap the waybill, then tap **Stuck & Sent → Next Parcel**. The AI reads the courier & tracking no. and saves in the background under **Sending**. When a card turns green, tap **Share to PIC** (or **Edit** to fix a wrong tracking no.). A red card means the AI could not read the tracking no.: type it in and tap **Save & Send**. A wrong order can be removed with **Delete this order**.
- **Photo cleanup (optional):** in Apps Script, choose `setupAutoCleanup` in the function menu and click **Run** once. Every night it moves photos of orders sent more than 60 days ago (`PHOTO_KEEP_DAYS`) to Drive Trash. Sheet rows are kept. Run `stopAutoCleanup` to turn it off.

> **After this update:** paste the new `google-apps-script/Code.gs` into Apps Script and redeploy (**Deploy → Manage deployments → Edit → Version: New version → Deploy**). The Delete button will not work until you do.
