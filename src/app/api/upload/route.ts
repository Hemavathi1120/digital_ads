import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_BUCKETS = new Set(["brand-assets", "project-assets", "deliverables"]);

export async function POST(request: Request) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const rawBucket = String(formData.get("bucket") || "project-assets");
    const bucket = ALLOWED_BUCKETS.has(rawBucket) ? rawBucket : "project-assets";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }
    if (file.size > 250 * 1024 * 1024) {
      return NextResponse.json({ error: "File exceeds 250 MB upload limit" }, { status: 400 });
    }

    const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

    if (cloudName && uploadPreset) {
      const cloudForm = new FormData();
      cloudForm.append("file", file);
      cloudForm.append("upload_preset", uploadPreset);
      cloudForm.append("folder", `datai2i/${bucket}`);

      const cloudRes = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/auto/upload`,
        { method: "POST", body: cloudForm }
      );
      const cloudJson = (await cloudRes.json()) as {
        secure_url?: string;
        public_id?: string;
        bytes?: number;
        error?: { message?: string };
      };
      if (cloudRes.ok && cloudJson.secure_url) {
        return NextResponse.json({
          url: cloudJson.secure_url,
          storagePath: cloudJson.public_id ?? null,
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          size: cloudJson.bytes ?? file.size,
          provider: "cloudinary",
        });
      }
      // If Cloudinary preset rejects a file type or fails, fall through to Supabase Storage / preview fallback
      if (!isSupabaseConfigured()) {
        return NextResponse.json(
          { error: cloudJson.error?.message || "Cloudinary upload failed" },
          { status: 400 }
        );
      }
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${auth.user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;

    if (isSupabaseConfigured()) {
      const supabase = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
      if (!supabase) {
        return NextResponse.json({ error: "Supabase unavailable" }, { status: 500 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const { error } = await supabase.storage.from(bucket).upload(storagePath, buffer, {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      const permanentUrl = `/api/storage/file?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(storagePath)}`;

      return NextResponse.json({
        url: permanentUrl,
        storagePath,
        name: file.name,
        mimeType: file.type,
        size: file.size,
        provider: "supabase",
      });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const dataUrl =
      file.size <= 2 * 1024 * 1024
        ? `data:${file.type || "application/octet-stream"};base64,${buffer.toString("base64")}`
        : `data:text/plain;charset=utf-8,${encodeURIComponent(`Uploaded file: ${file.name} (${file.size} bytes)`)}`;

    return NextResponse.json({
      url: dataUrl,
      storagePath: null,
      name: file.name,
      mimeType: file.type || "application/octet-stream",
      size: file.size,
      provider: "preview",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 400 }
    );
  }
}
