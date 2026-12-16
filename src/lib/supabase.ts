import { createClient, SupabaseClient } from '@supabase/supabase-js';

const fallbackUrl = 'https://tzucpzuvqegwozfozsdw.supabase.co';
const fallbackKey = 'sb_publishable_m9jFHb0cxN2S7WPhXzyAvg_xQ_xtpdT';

const envUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

const supabaseUrl = envUrl && !envUrl.includes('your-project') ? envUrl : fallbackUrl;
const supabaseAnonKey = envKey && !envKey.includes('your-supabase') ? envKey : fallbackKey;

export const SUPABASE_BUCKET = 'album-photos';
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;
