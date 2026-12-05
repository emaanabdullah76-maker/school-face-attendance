import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = 'https://ccswzrgavbumxkzuzfah.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_KAIO3r8wtCab2-jsCMUMjA_5uBD74ow';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
