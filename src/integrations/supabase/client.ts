import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

// Preenchidos na publicação (.github/workflows/publicar.yml) ou no .env.local para rodar no computador.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});
