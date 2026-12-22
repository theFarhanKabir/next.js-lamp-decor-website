import { createClient } from "@supabase/supabase-js";

const email = process.argv[2]?.trim().toLowerCase();
const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Usage: npm run grant-admin -- company@example.com");
  process.exit(1);
}
if (!supabaseUrl || !secretKey) {
  console.error("Set SUPABASE_URL and SUPABASE_SECRET_KEY in backend/.env or the root .env.local first.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let page = 1;
let match = null;
while (!match) {
  const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) {
    console.error(`Could not find the Auth user: ${error.message}`);
    process.exit(1);
  }
  match = data.users.find((user) => user.email?.toLowerCase() === email) ?? null;
  if (match || data.users.length < 1000) break;
  page += 1;
}

if (!match) {
  console.error(`No Supabase Auth user exists for ${email}. Create the user in Authentication → Users first.`);
  process.exit(1);
}

const { data, error } = await supabase.auth.admin.updateUserById(match.id, {
  app_metadata: { ...match.app_metadata, role: "admin" },
});
if (error) {
  console.error(`Could not grant admin access: ${error.message}`);
  process.exit(1);
}

if (data.user.app_metadata?.role !== "admin") {
  console.error("Supabase did not confirm the admin role update.");
  process.exit(1);
}
console.log(`Admin access granted to ${email}. Sign out and sign back in to refresh the session.`);
