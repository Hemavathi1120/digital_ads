import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) throw new Error(".env.local not found");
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
  { email: "sme@datai2i.com", fullName: "Priya Nair", roleKey: "sme", depts: [] },
  { email: "hemavathi@gmail.com", fullName: "Hemavathi Rao", roleKey: "art_director", depts: [] },
  { email: "vikram@datai2i.com", fullName: "Vikram Deshmukh", roleKey: "art_director", depts: [] },
  { email: "arjun@datai2i.com", fullName: "Arjun Menon", roleKey: "team_member", depts: ["content_creator"] },
  { email: "meera@datai2i.com", fullName: "Meera Krishnan", roleKey: "team_member", depts: ["web_developer"] },
  { email: "kabir@datai2i.com", fullName: "Kabir Verma", roleKey: "team_member", depts: ["marketing", "content_creator"] },
  { email: "client@aurabotanics.com", fullName: "Elena Vance", roleKey: "client", depts: [] },
  { email: "founder@novafintech.io", fullName: "Rohan Kapoor", roleKey: "client", depts: [] },
];

async function run() {
  const { error: schemaCheck } = await supabase.from("work_items").select("id").limit(1);
  if (schemaCheck) {
    console.error("Hierarchical schema not ready yet:", schemaCheck.message);
    console.error("Please run supabase/ALL_IN_ONE_SETUP.sql (or 0004_hierarchical_workflow.sql) in your Supabase SQL Editor first.");
    process.exit(1);
  }

  for (const bucket of ["brand-assets", "project-assets", "deliverables"]) {
    await supabase.storage.createBucket(bucket, { public: false }).catch(() => {});
  }

  const { data: existingList } = await supabase.auth.admin.listUsers({ perPage: 200 });
  const existingUsers = existingList?.users ?? [];
  const userIds = {};

  for (const existing of existingUsers) {
    if (existing.email && !USERS.some((u) => u.email === existing.email.toLowerCase())) {
      const { data: prof } = await supabase
        .from("profiles")
        .select("role_key")
        .eq("id", existing.id)
        .maybeSingle();
      if (!prof) {
        await supabase.from("profiles").upsert({
          id: existing.id,
          email: existing.email.toLowerCase(),
          full_name: existing.user_metadata?.full_name || existing.email.split("@")[0],
          role_key: "sme",
          is_approved: true,
          is_active: true,
        });
      }
      userIds[existing.email.toLowerCase()] = existing.id;
    }
  }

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
    }
    userIds[u.email] = found.id;

    await supabase.from("profiles").upsert({
      id: found.id,
      email: u.email,
      full_name: u.fullName,
      role_key: u.roleKey,
      department_key: u.depts[0] ?? null,
      is_approved: true,
      is_active: true,
      invited_by: userIds["sme@datai2i.com"] ?? null,
    });

    if (u.depts.length > 0) {
      await supabase
        .from("user_departments")
        .upsert(u.depts.map((dk) => ({ user_id: found.id, department_key: dk })));
    }
  }

  const { data: existingClients } = await supabase.from("clients").select("id");
  if (!existingClients || existingClients.length === 0) {
    const smeId = userIds["saidhuhema11@gmail.com"] ?? userIds["sme@datai2i.com"];
    const adId = userIds["hemavathi@gmail.com"];
    const nowIso = new Date().toISOString();

    const { data: aura } = await supabase
      .from("clients")
      .insert({
        business_name: "Aura Botanics",
        contact_person: "Elena Vance",
        email: "client@aurabotanics.com",
        phone: "+1 (415) 890-3321",
        address: "420 Valencia St, San Francisco, CA 94103",
        website: "https://aurabotanics.example.com",
        requirements: "Launch clean botanical skincare with AI product visuals, promotional reels & Meta ads.",
        priority: "high",
        publication_status: "published",
        published_at: nowIso,
        responsible_art_director_id: adId,
        art_director_claimed_at: nowIso,
        created_by: smeId,
      })
      .select("*")
      .single();

    if (aura) {
      await supabase.from("client_members").upsert({
        client_id: aura.id,
        user_id: userIds["client@aurabotanics.com"],
        access_role: "client_owner",
      });
      const { data: proj } = await supabase
        .from("projects")
        .insert({
          client_id: aura.id,
          title: "Aura Botanics — Winter Launch",
          description: "Parallel Content Creator + Marketing campaign.",
          requirements: aura.requirements,
          priority: "high",
          status: "in_progress",
          publication_status: "published",
          published_at: nowIso,
          work_published_at: nowIso,
          responsible_art_director_id: adId,
          art_director_claimed_at: nowIso,
          progress: 45,
          created_by: smeId,
        })
        .select("*")
        .single();

      if (proj) {
        await supabase.from("project_departments").insert([
          {
            project_id: proj.id,
            client_id: aura.id,
            department_key: "content_creator",
            instructions: "Produce 6 AI serum hero renders + 30s launch reel.",
            expected_deliverables: "6 renders + reel master",
            is_published: true,
            published_at: nowIso,
          },
          {
            project_id: proj.id,
            client_id: aura.id,
            department_key: "marketing",
            instructions: "Configure Meta & Google acquisition funnel.",
            expected_deliverables: "Campaign architecture deck",
            is_published: true,
            published_at: nowIso,
          },
        ]);
        await supabase.from("work_items").insert([
          {
            project_id: proj.id,
            client_id: aura.id,
            department_key: "content_creator",
            title: "Botanical Hero Visuals & 30s Reel",
            instructions: "Produce 6 AI serum hero renders + 30s launch reel.",
            priority: "high",
            status: "available",
            progress: 10,
            is_published: true,
            published_at: nowIso,
          },
          {
            project_id: proj.id,
            client_id: aura.id,
            department_key: "marketing",
            title: "Q4 Meta & Google Acquisition Funnel",
            instructions: "Configure Meta & Google acquisition funnel.",
            priority: "high",
            status: "claimed",
            owner_id: userIds["kabir@datai2i.com"],
            claimed_at: nowIso,
            progress: 35,
            is_published: true,
            published_at: nowIso,
          },
        ]);
      }
    }

    await supabase.from("clients").insert({
      business_name: "Velvet Roast Coffee",
      contact_person: "Sana Mirza",
      email: "sana@velvetroast.co",
      phone: "+44 20 7946 0821",
      address: "88 Redchurch St, London",
      requirements: "Published brief awaiting Art Director responsibility claim.",
      priority: "medium",
      publication_status: "published",
      published_at: nowIso,
      created_by: smeId,
    });

    await supabase.from("clients").insert({
      business_name: "Solaris Clean Energy",
      contact_person: "Maya Patel",
      email: "maya@solarisenergy.io",
      phone: "+1 (512) 555-0194",
      address: "301 Congress Ave, Austin, TX",
      requirements: "Draft client brief visible only to SME.",
      priority: "medium",
      publication_status: "draft",
      created_by: smeId,
    });
  }

  console.log("Hierarchical Supabase seeding completed cleanly!");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
