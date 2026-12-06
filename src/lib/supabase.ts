import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './supabaseConfig';

export { SUPABASE_KEY, SUPABASE_URL };
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
