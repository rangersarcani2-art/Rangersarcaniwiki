
import { createClient } from
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL =
    "https://ilajevnzyounaxbbebxo.supabase.co";

const SUPABASE_KEY =
    "sb_publishable_Fq7xgeprf6x8aeUI-oGu3g_ofHrIYLx";

export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);
