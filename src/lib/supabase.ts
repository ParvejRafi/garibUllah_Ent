// Supabase connection. Only the PUBLIC key goes in the browser.
// Real protection comes from Row Level Security in the database.
// If the two settings are missing, the app runs in demo mode (sample data).

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { toBn } from "./bn";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_KEY;

export const isConfigured = Boolean(url && key);

export const supabase: SupabaseClient | null = isConfigured ? createClient(url!, key!) : null;

export const PHOTO_BUCKET = "product-photos";

/** Turn a Supabase/network error into a short Bengali message. */
export function bengaliError(err: unknown): string {
  const msg = err instanceof Error ? err.message : typeof err === "object" && err && "message" in err ? String((err as { message: unknown }).message) : String(err);
  if (/failed to fetch|network|load failed|fetch/i.test(msg)) {
    return "ইন্টারনেট নেই বা সংযোগ হয়নি। কিছু সেভ হয়নি। ইন্টারনেট এলে আবার চেষ্টা করুন।";
  }
  if (/invalid login/i.test(msg)) return "ইমেইল বা পাসওয়ার্ড ঠিক নেই।";
  if (/duplicate key.*barcode|products_barcode_unique/i.test(msg)) {
    return "এই বারকোড দিয়ে আরেকটি পণ্য আছে।";
  }
  if (/row-level security|permission denied/i.test(msg)) return "এই কাজের অনুমতি নেই।";
  if (/could not find the (function|table)|schema cache|PGRST20[25]/i.test(msg)) {
    return "ডাটাবেসে নতুন আপডেট (SQL ফাইল) এখনো চালানো হয়নি। আগে Supabase-এর SQL Editor-এ সর্বশেষ ফাইলটি Run করুন।";
  }
  // Messages written in our database functions are already in Bengali
  // (numbers inside them come as English digits, so convert those).
  if (/[\u0980-\u09FF]/.test(msg)) return toBn(msg);
  return "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।";
}
