BEGIN;

ALTER TABLE public.quests
ADD COLUMN IF NOT EXISTS npc_route_code text;

-- Keep existing save_quest RPC intact. Both saves happen in one transaction.
CREATE OR REPLACE FUNCTION public.save_quest_with_npc(p_quest jsonb, p_blocks jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_id uuid;
    v_code text := NULLIF(btrim(p_quest->>'npc_route_code'), '');
    v_payload text;
    v_bytes bytea;
BEGIN
    IF NOT COALESCE(public.is_wiki_admin(), false) THEN
        RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
    END IF;

    IF v_code IS NOT NULL THEN
        IF length(v_code) > 256 OR v_code !~ '^RA#[A-Za-z0-9_-]+={0,2}$' THEN
            RAISE EXCEPTION 'Invalid NPC route code';
        END IF;
        v_payload := translate(rtrim(substr(v_code, 4), '='), '-_', '+/');
        v_payload := v_payload || repeat('=', (4 - length(v_payload) % 4) % 4);
        v_bytes := decode(v_payload, 'base64');
        IF octet_length(v_bytes) < 16 THEN
            RAISE EXCEPTION 'Invalid NPC route data';
        END IF;
        -- Version 1, exactly one recorded point (little-endian uint32).
        IF substring(v_bytes FROM 1 FOR 8) <> decode('0100000001000000', 'hex') THEN
            RAISE EXCEPTION 'NPC location must contain exactly one route point';
        END IF;
    END IF;

    v_id := public.save_quest(p_quest - 'npc_route_code', p_blocks);
    UPDATE public.quests SET npc_route_code = v_code WHERE id = v_id;
    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_quest_with_npc(jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_quest_with_npc(jsonb, jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
