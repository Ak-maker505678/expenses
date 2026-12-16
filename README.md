# 1 Magnolia Lane expenses

A website where employees submit expense claims under the company's Travel, Food, Expenses & Reimbursement Policy. Each department's functional head reviews them, Finance checks them, Management approves the larger ones and policy exceptions, and Finance records the payout on the 15th. It includes the policy itself, a dashboard, and Excel import and export.

- **Website hosting:** GitHub Pages (free)
- **Data, bills and sign-in:** Supabase (free plan to start)
- **Works on phones:** open the website and choose **Add to Home Screen** to use it like an app.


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

1. On the **Team** tab, add each colleague's work email with their **department**, **grade** and employee ID. Choose **Finance** for people who check claims and record payments, and tick **Management approver** for the people who give Management approval.
2. Still on the Team tab, choose a **functional head** and an **alternate** for each department. Leave Finance and Accounts and the Founder's Office without a head: the policy has a Management approver review those.
3. Fix anything listed under **Setup check** (for example, you need at least two Finance people and two Management approvers so everyone's own claims can be checked).
4. Optionally add events or projects on the **Events** tab, one by one or with **Add several** from Excel. Flowers, event logistics and venue transport must be tagged to one.
5. Send everyone the website link. Each person reads and accepts the policy on the **Policy** tab before their first claim.

**How a claim moves (policy section 9):** employee submits → their department's functional head (or alternate) reviews it → Finance checks it → Management approves it if it's above ₹15,000, over a policy cap, a client gift or "other" → Finance marks it reimbursed with the UTR/UPI reference on the 15th. A functional head's own claims, Finance's claims and claims from departments without a head are reviewed by a Management approver instead. Nobody can approve their own claim or approve the same claim twice.

**Policy rules the website enforces:** the caps for air, rail, hotel (per night) and meals by grade; mileage at ₹4/km (two-wheeler) and ₹10/km (car), calculated automatically; a reason for anything over a cap; approval in advance for client meals, hospitality, emergency purchases, gifts, claims above ₹30,000 and air travel by operations staff; a reason for claims more than 7 days late; bills for everything except mileage, with a note allowed instead for public transport, autos, porterage and parking.

**The policy text** is stored in the database (table `app_settings`, key `policy`), not in this repository, so only signed-in team members can read it. The caps are part of the website's code and the database rules (`supabase/setup.sql`); changing a cap means changing both.

---

## Good to know

- **Free plan pausing:** Supabase pauses free projects after about a week with no activity. If that happens, open the Supabase dashboard and click **Resume project**. Your data comes back. The Pro plan (from $25/month) never pauses.
- **Backups:** the free plan has no automatic backups. Use **Download Excel** on the All expenses tab regularly, or move to Pro for daily backups.
- **Storage:** the free plan includes 500 MB of data and 1 GB of bill files. Photos are shrunk before upload, so that's a few thousand bills.
- **Security:** every rule is enforced by the database, not just the website. People see their own claims; functional heads see their departments' claims; Finance, Management approvers and the owner see everything. Bills are private files that open only for people allowed to see the claim. The publishable key in `config.js` is designed to be public, but keep the secret key private.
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
| `api.js` | Talks to Supabase |
| `config.js` | **Your settings**: the only file you need to edit |
| `supabase/setup.sql` | Creates the database, rules and approval functions |
| `vendor/supabase.js` | Supabase's official browser library (v2.119.2) |
| `manifest.webmanifest`, `icons/` | Lets phones install it like an app |
| `privacy.html`, `terms.html` | Privacy policy and terms of service (linked from the sign-in screen). The contact email comes from `config.js` |
