// =====================================================================
//  Settings for your expense website. Edit this file on GitHub.
// =====================================================================
window.EXPENSES_CONFIG = {
  // From Supabase: Project Settings > API (or the Connect button).
  // Leave both empty to try the website in preview mode.
  supabaseUrl: "https://csbldagpwamvnysadgms.supabase.co",
  supabaseKey: "sb_publishable_uGVTIWkd1ICzcCai9CJPYg_QtCsCKXm",          // the PUBLISHABLE (anon) key. Never the secret / service_role key.

  // Sign-in options shown on the sign-in screen.
  googleSignIn: false,      // set to true after switching on Google in Supabase (see README)
  emailSignIn: true,        // "Email me a sign-in link"

  // Shown on the privacy policy and terms pages as the contact for questions.
  contactEmail: "aneeshkhattar5305@gmail.com",

  // Optional: shown in the header, e.g. "Acme" becomes "Acme expenses".
  companyName: ""
};
