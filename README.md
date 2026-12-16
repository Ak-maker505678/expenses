# Event expenses

A website where your team uploads event bills, the event head approves them, Finance approves and records the payout, and everyone sees where each claim stands. It includes a dashboard and Excel import and export.

- **Website hosting:** GitHub Pages (free)
- **Data, bills and sign-in:** Supabase (free plan to start)
- **Works on phones:** open the website and choose **Add to Home Screen** to use it like an app.

Until Supabase is connected, the website runs in **preview mode**. Data then stays in your own browser, so you can try it straight away.

---

## Part 1 — Put the website on GitHub (about 5 minutes)

1. Sign in to [github.com](https://github.com), or create a free account.
2. Click **+** (top right) → **New repository**.
   - Name: `expenses` (or any name you like)
   - Choose **Public**. Free GitHub accounts can only publish public repositories. Your expense data is not in the repository; it lives in Supabase behind the sign-in.
   - Click **Create repository**.
3. On the new repository page, click **uploading an existing file**.
4. Unzip the file you got from Claude, open the folder, select **everything inside it** (including the `vendor`, `icons` and `supabase` folders) and drag it onto the GitHub page. Click **Commit changes**.
5. Go to **Settings** → **Pages**. Under **Branch**, choose `main` and `/ (root)`, then click **Save**.
6. After a minute or two, your website is live at
   `https://YOUR-GITHUB-NAME.github.io/expenses/`

Open it. You'll see the preview banner. Click **Load sample data** to look around.

---

## Part 2 — Connect Supabase (about 15 minutes)

### 2.1 Create the project
1. Go to [supabase.com](https://supabase.com) and sign up (signing in with your GitHub account is easiest).
2. Click **New project**.
   - Name: `expenses`
   - Database password: click **Generate a password** and save it somewhere safe.
   - Region: **Mumbai** (closest to India)
   - Plan: **Free**
3. Wait a minute for the project to be ready.

### 2.2 Create the tables and security rules
1. In your Supabase project, open **SQL Editor** → **New query**.
2. Open `supabase/setup.sql` from the zip in a text editor, copy everything, and paste it into the query box.
3. Near the top, replace `you@example.com` with **your own email address** (the one you will sign in with). You become the owner.
4. Click **Run**. You should see: *Done. your@email is the owner.*

> You can run this script again later. It keeps your data.

### 2.3 Tell Supabase your website address
1. Open **Authentication** → **URL Configuration**.
2. **Site URL:** your website address, for example `https://YOUR-GITHUB-NAME.github.io/expenses/`
3. Under **Redirect URLs**, click **Add URL** and add the same address. Save.

### 2.4 Copy two values into `config.js`
1. In Supabase, click **Connect** (top of the project), or open **Project Settings** → **API Keys**.
2. Copy:
   - the **Project URL** (looks like `https://abcdefgh.supabase.co`)
   - the **publishable key** (starts with `sb_publishable_`, or the older **anon public** key)
   - ⚠️ Never copy the **secret** or **service_role** key. The website refuses to run if you paste it by mistake.
3. On GitHub, open `config.js`, click the ✏️ pencil, and paste them between the quotes:
   ```js
   supabaseUrl: "https://abcdefgh.supabase.co",
   supabaseKey: "sb_publishable_xxxxxxxx",
   ```
4. Click **Commit changes**. After a minute, reload your website.

### 2.5 Sign in
Enter your email and click **Email me a sign-in link**. Open the link **on the same device and browser**. You're in as the owner.

---

## Part 3 — Let your colleagues sign in

Supabase's built-in email sender only sends **2 emails an hour**, and only to members of your Supabase project. That's enough for you, but not for a team. Pick **one** of these (both free):

### Option A — Google sign-in (if your team uses Gmail or Google Workspace)
1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create a project (any name).
2. **APIs & Services** → **OAuth consent screen**: choose **External**, enter an app name (e.g. "Acme expenses") and your email, save. Then **Publish app** so anyone at your company can use it.
3. **APIs & Services** → **Credentials** → **Create credentials** → **OAuth client ID** → **Web application**.
   - Under **Authorized redirect URIs**, add: `https://YOUR-PROJECT.supabase.co/auth/v1/callback` (use your Project URL from step 2.4, then add `/auth/v1/callback`).
   - Click **Create**, and copy the **Client ID** and **Client secret**.
4. In Supabase: **Authentication** → **Sign In / Providers** → **Google**. Switch it on, paste the Client ID and Client secret, and save. The client secret goes only into Supabase, never into the website.
5. In `config.js` on GitHub, change `googleSignIn: false` to `googleSignIn: true` and commit.

### Option B — Email links through a free email service
1. Create a free account with an email-sending service such as [Brevo](https://www.brevo.com), and verify the address you'll send from (e.g. `expenses@yourcompany.com`).
2. In Brevo, find the **SMTP** settings and create an **SMTP key**. Note the server, port, login and key.
3. In Supabase: **Authentication** → **Emails** → **SMTP Settings** → turn on **custom SMTP**, fill in those details and the sender address, and save.
4. In Supabase: **Authentication** → **Rate Limits** → raise **emails per hour** (for example to 60).

Menu names in Google, Brevo and Supabase can differ slightly from what's written here.

---

## Part 4 — Run your team

1. On the **Team** tab, add each colleague's work email. Choose **Finance** for people who give the second approval and record payments.
2. On the **Events** tab, add events one by one or use **Add several** to paste them from Excel. Choose an **event head** for each.
3. Send everyone the website link.

**How a claim moves:** employee submits → event head approves → Finance approves → Finance marks it reimbursed with the UTR/UPI reference. Claims without an event head, or submitted by the event head, go straight to Finance. Nobody can approve their own claim, except the owner at the Finance step.

---

## Good to know

- **Free plan pausing:** Supabase pauses free projects after about a week with no activity. If that happens, open the Supabase dashboard and click **Resume project**. Your data comes back. The Pro plan (from $25/month) never pauses.
- **Backups:** the free plan has no automatic backups. Use **Download Excel** on the All expenses tab regularly, or move to Pro for daily backups.
- **Storage:** the free plan includes 500 MB of data and 1 GB of bill files. Photos are shrunk before upload, so that's a few thousand bills.
- **Security:** every rule is enforced by the database, not just the website. People only see their own claims; event heads see their events; Finance and the owner see everything. Bills are private files that open only for people allowed to see the claim. The publishable key in `config.js` is designed to be public, but keep the secret key private.
- **Removing someone:** remove them on the Team tab and they lose access at once. Their past claims stay in the records.

## Troubleshooting

| Problem | Fix |
|---|---|
| "You're not on the team yet" | The owner adds that exact email on the Team tab. |
| Sign-in link opens the wrong page or "localhost" | Check step 2.3: Site URL and Redirect URLs must be your website address. |
| "Too many sign-in emails" | You've hit the built-in 2-per-hour limit. Set up Option A or B. |
| "Setup needed" screen | Something in `config.js` is wrong. Read the message on screen. |
| Everything stopped loading | The free project may be paused. Resume it in Supabase. |

## Files

| File | What it is |
|---|---|
| `index.html`, `app.js` | The website |
| `api.js` | Talks to Supabase (or preview storage) |
| `config.js` | **Your settings**: the only file you need to edit |
| `supabase/setup.sql` | Creates the database, rules and approval functions |
| `vendor/supabase.js` | Supabase's official browser library (v2.119.2) |
| `manifest.webmanifest`, `icons/` | Lets phones install it like an app |
| `privacy.html`, `terms.html` | Privacy policy and terms of service (linked from the sign-in screen). The contact email comes from `config.js` |
