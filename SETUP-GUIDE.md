# Setup guide — get Tempo live in ~25 minutes

You'll create three free accounts (Vercel, Upstash, Google Cloud), paste a few
values, and deploy. Follow in order. Copy secret values into a scratch note as
you go — you'll paste them into Vercel near the end.

> Tip: keep a blank note open. Every time you see **📋 SAVE**, paste that value in.

---

## Step 1 — Put the code on GitHub
Vercel deploys from a GitHub repo.

1. Create a free account at **github.com** if you don't have one.
2. Make a new repository (e.g. `tempo`), **Private**.
3. Upload this whole folder to it. Easiest way without tools:
   - On the new repo page, click **"uploading an existing file"**.
   - Drag in **all** files and folders from this project (including the `app/`
     and `lib/` folders). Commit.
   - *(If you know git: `git init && git add . && git commit -m init` then push.)*

---

## Step 2 — Create the database (Upstash Redis) — free
1. Go to **upstash.com**, sign up (you can use "Continue with GitHub").
2. Click **Create Database** → name it `tempo` → pick a region near you →
   **Create**.
3. On the database page, scroll to **REST API**. You'll see two values:
   - `UPSTASH_REDIS_REST_URL`  →  📋 **SAVE**
   - `UPSTASH_REDIS_REST_TOKEN`  →  📋 **SAVE**

*(Alternatively you can add Upstash from inside Vercel later via the
Marketplace, which sets these automatically — but copying them now is simplest.)*

---

## Step 3 — Deploy to Vercel (to get your app's URL)
We deploy first so you know your URL, which Google needs in the next step.

1. Go to **vercel.com**, sign up with **GitHub**.
2. Click **Add New… → Project**, find your `tempo` repo, click **Import**.
3. Vercel auto-detects Next.js. **Before clicking Deploy**, open
   **Environment Variables** and add these (we'll add the Google ones in Step 5):

   | Name | Value |
   |---|---|
   | `UPSTASH_REDIS_REST_URL` | (from Step 2) |
   | `UPSTASH_REDIS_REST_TOKEN` | (from Step 2) |
   | `APP_PASSWORD` | a long password **you invent** — 📋 SAVE it |
   | `CRON_SECRET` | a long random string **you invent** — 📋 SAVE it |

   (For random strings, mash the keyboard or use a password generator.)
4. Click **Deploy**. Wait ~1 minute.
5. When it's done, click **Visit** (or **Continue to Dashboard → Domains**).
   Copy your URL, e.g. `https://tempo-xxxx.vercel.app`  →  📋 **SAVE** (this is
   your **APP URL**).

It will load and ask for your app password — that's correct. It just can't
connect Gmail yet. On to Google.

---

## Step 4 — Create Google OAuth credentials
This lets the app send through *your* Gmail.

### 4a. Create a project + enable the Gmail API
1. Go to **console.cloud.google.com**.
2. Top bar → project dropdown → **New Project** → name it `Tempo` → **Create**.
   Make sure it's selected.
3. Search bar → type **"Gmail API"** → open it → **Enable**.

### 4b. Configure the consent screen
1. Left menu → **APIs & Services → OAuth consent screen**.
2. User type: **External** → **Create**.
3. Fill required fields: App name `Tempo`, your email for support + developer
   contact. Skip the rest → **Save and Continue**.
4. **Scopes** page → **Save and Continue** (we request scopes from code; you can
   optionally click "Add or Remove Scopes" and add `.../auth/gmail.send`).
5. **Test users** → **Add Users** → enter **your own Gmail address** →
   **Save and Continue**. *(This is the key step — test users skip Google's
   verification. Add any address you'll connect.)*
6. Back to dashboard.

### 4c. Create the OAuth client ID
1. Left menu → **APIs & Services → Credentials**.
2. **+ Create Credentials → OAuth client ID**.
3. Application type: **Web application**. Name: `Tempo Web`.
4. Under **Authorized redirect URIs**, click **+ Add URI** and paste your
   **APP URL** from Step 3 with `/api/auth/callback` on the end, e.g.:
   ```
   https://tempo-xxxx.vercel.app/api/auth/callback
   ```
   (Exact match matters — no trailing slash, https, your real domain.)
5. **Create**. A popup shows:
   - **Client ID**  →  📋 **SAVE**
   - **Client secret**  →  📋 **SAVE**

---

## Step 5 — Add the Google values to Vercel & redeploy
1. In **Vercel → your project → Settings → Environment Variables**, add:

   | Name | Value |
   |---|---|
   | `GOOGLE_CLIENT_ID` | (from Step 4c) |
   | `GOOGLE_CLIENT_SECRET` | (from Step 4c) |

2. Go to **Deployments** → the latest one → **⋯ → Redeploy** (so the new
   variables take effect).

---

## Step 6 — Connect your Gmail
1. Open your **APP URL**.
2. Enter your **APP_PASSWORD** → Unlock.
3. Click **Connect Gmail**.
4. Choose your Google account. You'll see **"Google hasn't verified this app."**
   → click **Advanced** → **Go to Tempo (unsafe)**. This is expected because you
   didn't pay for Google's review; it's *your* app sending through *your* account.
5. Approve the permissions — you'll now see **"Send email on your behalf"** and
   **"Read your email messages and settings"** (the read permission is what
   powers the Replies inbox; it's only used to check threads you started).
6. You'll land back on Tempo with **"Gmail connected ✓"** and your address in the
   top-right pill.

> **Already connected from an earlier version?** When you add the Replies feature
> you're adding a new permission, so you must **Disconnect** in the app and
> **Connect Gmail** again to grant it. (If the consent screen doesn't re-ask,
> remove Tempo at **myaccount.google.com/permissions** first, then reconnect.)

> If you see "Google didn't return a refresh token": go to
> **myaccount.google.com/permissions**, remove **Tempo**, then connect again.

---

## Step 7 — Turn on the scheduler (so it sends while you're away)
The app only sends when something calls `/api/cron`. Set up a free pinger:

1. Go to **cron-job.org**, sign up (free).
2. **Create cronjob**:
   - **Title**: Tempo sender
   - **URL**:
     ```
     https://YOUR-APP-URL/api/cron?key=YOUR_CRON_SECRET
     ```
     (use your APP URL and the `CRON_SECRET` you saved)
   - **Schedule**: **Every 2 minutes** (or "every 5 minutes" — your choice of
     accuracy)
   - Save.
3. Click **Run now** once to test — it should return `{"ran":true,...}`.

That's it. Now any email you schedule will send within ~2 minutes of its time,
even with your laptop closed.

*(Vercel's built-in cron in `vercel.json` also calls this once a day as a
backstop. On Vercel's free plan that built-in cron only runs ~once daily, which
is why cron-job.org does the real work. If you upgrade to Vercel Pro, you can
delete the cron-job.org step and change the `vercel.json` schedule to
`"* * * * *"` for every-minute sending.)*

---

## Step 8 — Send a test
1. In Tempo: Subject `Test`, Message `Hi {{name}}, this is a test.`
2. Add **your own email** as the recipient.
3. Set the date/time to **2–3 minutes from now**.
4. Click **Schedule email** → it appears under **Scheduled**.
5. Wait for the cron to fire (or hit **➤ Send now** to test instantly).
6. Check your inbox. 🎉

---

## Troubleshooting
| Symptom | Fix |
|---|---|
| "Wrong password" on unlock | You're typing something other than `APP_PASSWORD`. Re-check the Vercel env var. |
| Connect Gmail → `redirect_uri_mismatch` | The redirect URI in Google (Step 4c) must exactly equal `https://your-app/api/auth/callback`. Fix and retry. |
| "unverified app" scary screen | Expected. Advanced → continue. To remove it you'd submit the app for Google verification (not needed for personal use). |
| Connected but nothing sends | Is the cron-job.org job running? Test the URL with `?key=` in a browser — it should return JSON, not 401. Check the email's time has actually passed. |
| Send fails / "failed" badge | Often Gmail's daily limit or a malformed address. Click the failed item to see the error; retry. |
| Changed an env var | Redeploy (Vercel → Deployments → Redeploy) for it to take effect. |

## Changing things later
- **New app password / secret**: update the env var in Vercel → Redeploy.
- **Connect a different Gmail**: Disconnect in the app, add that address as a
  Test User in Google, connect again.
- **Stop everything**: pause/delete the cron-job.org job; sending halts.
