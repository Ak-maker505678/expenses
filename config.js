// =====================================================================
//  Settings for your expense website. Edit this file on GitHub.
// =====================================================================
window.EXPENSES_CONFIG = {
  // From Supabase: Project Settings > API (or the Connect button).
  supabaseUrl: "https://csbldagpwamvnysadgms.supabase.co",
  supabaseKey: "sb_publishable_uGVTIWkd1ICzcCai9CJPYg_QtCsCKXm",          // the PUBLISHABLE (anon) key. Never the secret / service_role key.

  // Sign-in options shown on the sign-in screen.
  googleSignIn: true,       // "Continue with Google" (switched on in Supabase)
  emailSignIn: false,       // "Email me a sign-in link": turn on after setting up an email service (README, Part 3 Option B)

  // Shown on the privacy policy and terms pages as the contact for questions.
  contactEmail: "aneeshkhattar5305@gmail.com",

  // Shown in the header ("1 Magnolia Lane expenses") and on the privacy and terms pages.
  companyName: "1 Magnolia Lane",
  legalName: "1 Magnolia Lane Pvt. Ltd."
};
