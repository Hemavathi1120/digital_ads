export interface UploadedFileResult {
  url: string;
  storagePath: string | null;
  mimeType: string;
  size: number;
}

async function readResponseSafe(
  res: Response
): Promise<{ json: Record<string, unknown> | null; text: string }> {
  const text = await res.text();
  if (!text) return { json: null, text: "" };
  try {
    return { json: JSON.parse(text) as Record<string, unknown>, text };
  } catch {
    return { json: null, text };
  }
}

function formatHttpError(res: Response, json: Record<string, unknown> | null, text: string): string {
  if (json && typeof json.error === "string" && json.error) {
    return json.error;
  }
  if (res.status === 413 || /request entity too large/i.test(text)) {
    return "File is too large for direct server upload. Try a smaller file or wait a moment and retry.";
  }
  return `Upload failed (HTTP ${res.status})`;
}

/**
 * Uploads any workspace asset, brand file, or deliverable directly to Supabase Storage
 * via signed URL when available (avoiding server 413 limits on large videos), falling back
 * to `/api/upload` safely without crashing on non-JSON HTML responses.
 */
export async function uploadWorkspaceFile(
  file: File,
  bucket: "brand-assets" | "project-assets" | "deliverables"
): Promise<UploadedFileResult> {
  try {
    const signRes = await fetch("/api/upload/signed", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: file.name,
        fileType: file.type || "application/octet-stream",
        fileSize: file.size,
        bucket,
      }),
    });

    const { json: signJson, text: signText } = await readResponseSafe(signRes);
    if (!signRes.ok) {
      throw new Error(formatHttpError(signRes, signJson, signText));
    }

    if (
      signJson?.mode === "signed" &&
      typeof signJson.signedUrl === "string" &&
      typeof signJson.url === "string"
    ) {
      const putRes = await fetch(signJson.signedUrl, {
        method: "PUT",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
          "x-upsert": "false",
        },
        body: file,
      });

      if (putRes.ok) {
        return {
          url: signJson.url,
          storagePath:
            typeof signJson.storagePath === "string" ? signJson.storagePath : null,
          mimeType: file.type || "application/octet-stream",
          size: file.size,
        };
      }

      const { json: putJson, text: putText } = await readResponseSafe(putRes);
      if (putRes.status === 413) {
        throw new Error("File exceeds Supabase Storage object size limit for this bucket.");
      }
      // Fall through to server /api/upload only if reasonably sized
      if (file.size > 40 * 1024 * 1024) {
        throw new Error(formatHttpError(putRes, putJson, putText));
      }
    }
  } catch (err) {
    // Only fall through to /api/upload for smaller files if pre-signing itself isn't rejecting size
    const msg = err instanceof Error ? err.message : "";
    if (/exceeds|too large/i.test(msg) || file.size > 40 * 1024 * 1024) {
      throw err instanceof Error ? err : new Error("Upload failed");
    }
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("bucket", bucket);

  const upRes = await fetch("/api/upload", { method: "POST", body: formData });
  const { json, text } = await readResponseSafe(upRes);
  if (!upRes.ok || !json || typeof json.url !== "string") {
    throw new Error(formatHttpError(upRes, json, text));
  }

  return {
    url: json.url,
    storagePath: typeof json.storagePath === "string" ? json.storagePath : null,
    mimeType:
      typeof json.mimeType === "string"
        ? json.mimeType
        : file.type || "application/octet-stream",
    size: typeof json.size === "number" ? json.size : file.size,
  };
}
