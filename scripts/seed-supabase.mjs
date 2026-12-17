import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    throw new Error(".env.local not found");
  }
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  const env = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    env[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
  }
  return env;
}

const env = loadEnvLocal();
const supabase = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

const USERS = [
  { email: "sme@datai2i.com", fullName: "Priya Nair", roleKey: "sme", deptKey: null },
  { email: "hemavathi@gmail.com", fullName: "Hemavathi Rao", roleKey: "art_director", deptKey: "content_creator" },
  { email: "arjun@datai2i.com", fullName: "Arjun Menon", roleKey: "team_member", deptKey: "content_creator" },
  { email: "meera@datai2i.com", fullName: "Meera Krishnan", roleKey: "team_member", deptKey: "web_developer" },
  { email: "kabir@datai2i.com", fullName: "Kabir Verma", roleKey: "team_member", deptKey: "marketing" },
  { email: "client@aurabotanics.com", fullName: "Elena Vance", roleKey: "client", deptKey: null },
  { email: "founder@novafintech.io", fullName: "Rohan Kapoor", roleKey: "client", deptKey: null },
];

async function run() {
  // Verify schema exists first
  const { error: schemaCheck } = await supabase.from("roles").select("key").limit(1);
  if (schemaCheck) {
    console.error("Schema not ready yet:", schemaCheck.message);
    console.error("Please run supabase/ALL_IN_ONE_SETUP.sql in your Supabase SQL Editor first.");
    process.exit(1);
  }

  // Ensure buckets
  for (const bucket of ["brand-assets", "project-assets", "deliverables"]) {
    await supabase.storage.createBucket(bucket, { public: false }).catch(() => {});
  }

  const { data: existingList } = await supabase.auth.admin.listUsers({ perPage: 200 });
  const existingUsers = existingList?.users ?? [];
  const userIds = {};

  for (const u of USERS) {
    let found = existingUsers.find((x) => x.email?.toLowerCase() === u.email);
    if (!found) {
      const { data, error } = await supabase.auth.admin.createUser({
        email: u.email,
        password: "DataI2I@2026",
        email_confirm: true,
        user_metadata: { full_name: u.fullName, role_key: u.roleKey },
      });
      if (error) throw new Error(`Create user ${u.email}: ${error.message}`);
      found = data.user;
      console.log(`Created auth user: ${u.email}`);
    } else {
      console.log(`Found existing auth user: ${u.email}`);
    }
    userIds[u.email] = found.id;

    const { error: profErr } = await supabase.from("profiles").upsert({
      id: found.id,
      email: u.email,
      full_name: u.fullName,
      role_key: u.roleKey,
      department_key: u.deptKey,
      is_approved: true,
      is_active: true,
      invited_by: userIds["sme@datai2i.com"] ?? null,
    });
    if (profErr) throw new Error(`Upsert profile ${u.email}: ${profErr.message}`);
  }

  // Seed sample clients if none exist
  const { data: existingClients } = await supabase.from("clients").select("id, business_name");
  if (!existingClients || existingClients.length === 0) {
    const { data: aura } = await supabase
      .from("clients")
      .insert({
        business_name: "Aura Botanics",
        contact_person: "Elena Vance",
        email: "client@aurabotanics.com",
        phone: "+1 (415) 890-3321",
        address: "420 Valencia St, San Francisco, CA 94103",
        website: "https://aurabotanics.example.com",
        requirements:
          "Launch clean botanical skincare collection with AI product visuals, promotional video reels, and Meta paid acquisition funnel.",
        created_by: userIds["hemavathi@gmail.com"],
      })
      .select("*")
      .single();

    const { data: nova } = await supabase
      .from("clients")
      .insert({
        business_name: "Nova FinTech",
        contact_person: "Rohan Kapoor",
        email: "founder@novafintech.io",
        phone: "+91 98201 44120",
        address: "BKC Tower 3, Mumbai 400051",
        website: "https://novafintech.example.io",
        requirements:
          "Modernize treasury analytics web app, launch conversion landing page, and integrate AI onboarding assistant.",
        created_by: userIds["hemavathi@gmail.com"],
      })
      .select("*")
      .single();

    const memberIds = [
      userIds["arjun@datai2i.com"],
      userIds["meera@datai2i.com"],
      userIds["kabir@datai2i.com"],
    ];

    if (aura) {
      for (const uid of [...memberIds, userIds["client@aurabotanics.com"]]) {
        await supabase.from("client_members").upsert({
          client_id: aura.id,
          user_id: uid,
          access_role: uid === userIds["client@aurabotanics.com"] ? "client_owner" : "member",
        });
      }
      const { data: svcs } = await supabase.from("services").select("id, name").limit(6);
      const { data: proj1 } = await supabase
        .from("projects")
        .insert({
          client_id: aura.id,
          title: "Winter Botanical Launch Campaign",
          description: "Hero AI product visuals, 30s launch film, and social carousel pack.",
          requirements: "Deliver 6 studio-lit botanical bottle renders and 1 vertical launch reel.",
          priority: "high",
          status: "available",
          progress: 10,
          created_by: userIds["hemavathi@gmail.com"],
        })
        .select("*")
        .single();
      if (proj1 && svcs?.length) {
        await supabase
          .from("project_services")
          .insert(svcs.slice(0, 3).map((s) => ({ project_id: proj1.id, service_id: s.id })));
      }
    }

    if (nova) {
      for (const uid of [...memberIds, userIds["founder@novafintech.io"]]) {
        await supabase.from("client_members").upsert({
          client_id: nova.id,
          user_id: uid,
          access_role: uid === userIds["founder@novafintech.io"] ? "client_owner" : "member",
        });
      }
      await supabase.from("projects").insert({
        client_id: nova.id,
        title: "Treasury Insights Web App & Landing",
        description: "Next.js conversion landing experience and analytics dashboard.",
        requirements: "Build responsive marketing landing page and deploy Vercel preview.",
        priority: "urgent",
        status: "in_progress",
        progress: 55,
        owner_id: userIds["meera@datai2i.com"],
        claimed_at: new Date().toISOString(),
        created_by: userIds["hemavathi@gmail.com"],
      });
    }
    console.log("Seeded initial clients & projects into Supabase.");
  }

  console.log("Supabase seeding completed cleanly!");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

