import { createClient, SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase admin client and resume storage helpers.
 * Never import this module from any client component.
 */

export const RESUME_BUCKET = process.env.SUPABASE_RESUME_BUCKET || "resumes";

let cachedSupabaseAdmin: SupabaseClient | null = null;

/**
 * Lazily creates and caches the server-only Supabase admin client.
 * Returns null when SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing
 * so import time is unaffected and only resume routes report a 503 error.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  if (typeof window !== "undefined") {
    throw new Error("lib/supabaseAdmin is server-only and must not be imported in client components.");
  }

  if (cachedSupabaseAdmin) {
    return cachedSupabaseAdmin;
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }

  cachedSupabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedSupabaseAdmin;
}

/** Returns true when the buffer contains the standard %PDF- header. */
export function isPdfBuffer(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 1024).includes("%PDF-");
}

/**
 * Extracts the bucket-relative storage path from a Supabase Storage URL
 * for RESUME_BUCKET, or returns null when the URL does not match.
 */
export function extractResumeStoragePath(resumeUrl: string | null | undefined): string | null {
  if (!resumeUrl) return null;
  try {
    const parsed = new URL(resumeUrl);
    const markers = [
      `/storage/v1/object/public/${RESUME_BUCKET}/`,
      `/storage/v1/object/sign/${RESUME_BUCKET}/`,
      `/storage/v1/object/authenticated/${RESUME_BUCKET}/`,
    ];
    for (const marker of markers) {
      const index = parsed.pathname.indexOf(marker);
      if (index !== -1) {
        const rawPath = parsed.pathname.slice(index + marker.length);
        return rawPath ? decodeURIComponent(rawPath) : null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validates that a resume storage path is a safe, bucket-relative PDF path
 * belonging to the specified owner UID.
 */
export function isOwnResumePath(path: unknown, ownerUid: string): path is string {
  if (typeof path !== "string" || !ownerUid) {
    return false;
  }
  return (
    path.startsWith(`${ownerUid}/`) &&
    !path.includes("..") &&
    !path.includes("//") &&
    !path.startsWith("/") &&
    path.endsWith(".pdf")
  );
}
