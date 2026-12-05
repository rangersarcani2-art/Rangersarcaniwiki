BEGIN;
ALTER TABLE public.monsters ADD COLUMN IF NOT EXISTS source_data jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.monster_loot ADD COLUMN IF NOT EXISTS source_imported boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.save_wiki_monster(p_monster jsonb,p_loot jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE mid uuid; r jsonb;
BEGIN
 IF NOT coalesce(public.is_wiki_admin(),false) THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_monster) IS DISTINCT FROM 'object' OR jsonb_typeof(p_loot) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid monster or loot'; END IF;
 IF jsonb_array_length(p_loot)>1000 THEN RAISE EXCEPTION 'Too many loot entries'; END IF;
 mid:=coalesce((p_monster->>'id')::uuid,gen_random_uuid());
 INSERT INTO public.monsters(id,name,family,health,experience,description,image_url,status) VALUES(mid,btrim(p_monster->>'name'),nullif(btrim(p_monster->>'family'),''),(p_monster->>'health')::bigint,(p_monster->>'experience')::bigint,p_monster->>'description',p_monster->>'image_url',coalesce(p_monster->>'status','draft'))
 ON CONFLICT(id) DO UPDATE SET name=excluded.name,family=excluded.family,health=excluded.health,experience=excluded.experience,description=excluded.description,image_url=excluded.image_url,status=excluded.status,updated_at=now();
 IF p_monster ? 'source_data' THEN
   IF jsonb_typeof(p_monster->'source_data') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid source data'; END IF;
   UPDATE public.monsters SET source_data=p_monster->'source_data' WHERE id=mid;
 END IF;
 DELETE FROM public.monster_loot WHERE monster_id=mid;
 FOR r IN SELECT value FROM jsonb_array_elements(p_loot) LOOP
 INSERT INTO public.monster_loot(monster_id,item_id,rarity,quantity_min,quantity_max,chance,notes,source_imported) VALUES(mid,(r->>'item_id')::integer,coalesce(r->>'rarity','Unspecified'),(r->>'quantity_min')::integer,(r->>'quantity_max')::integer,(r->>'chance')::numeric,r->>'notes',coalesce((r->>'source_imported')::boolean,false));
 END LOOP;
 RETURN mid;
END $$;
REVOKE ALL ON FUNCTION public.save_wiki_monster(jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_wiki_monster(jsonb,jsonb) TO authenticated;

-- Only signed-in wiki administrators may import. Existing monster UUIDs, custom images,
-- descriptions, and EXP spot links are preserved. Manual linked loot takes precedence.
CREATE OR REPLACE FUNCTION public.import_wiki_bestiary(p_rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE m jsonb; l jsonb; mid uuid; n integer:=0; linked integer:=0; skipped integer:=0; iid integer; affected integer; copies integer; qmax integer; rate numeric;
BEGIN
 IF NOT coalesce(public.is_wiki_admin(),false) THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows)>50 THEN RAISE EXCEPTION 'Expected up to 50 monsters'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('wiki-bestiary-import',0));
 FOR m IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
   IF jsonb_typeof(m) IS DISTINCT FROM 'object' OR coalesce(btrim(m->>'n'),'')='' THEN RAISE EXCEPTION 'Invalid monster'; END IF;
   INSERT INTO public.monsters(name,family,health,experience,status,source_data)
   VALUES(btrim(m->>'n'),m->>'cl',(m->>'hp')::bigint,(m->>'xp')::bigint,'published',m)
   ON CONFLICT (lower(btrim(name))) DO UPDATE SET family=excluded.family,health=excluded.health,experience=excluded.experience,status='published',source_data=excluded.source_data,updated_at=now()
   RETURNING id INTO mid;
   n:=n+1;
   -- Only refresh rows created by this importer. Manual rows are untouched.
   DELETE FROM public.monster_loot WHERE monster_id=mid AND source_imported;
   FOR l IN SELECT value FROM jsonb_array_elements(coalesce(m->'lo','[]'::jsonb)) LOOP
     IF jsonb_typeof(l->'i') IS DISTINCT FROM 'number' THEN skipped:=skipped+1; CONTINUE; END IF;
     iid:=(l->>'i')::integer; rate:=(l->>'c')::numeric; qmax:=nullif(l->>'x','')::integer;
     SELECT count(*) INTO copies FROM jsonb_array_elements(coalesce(m->'lo','[]'::jsonb)) AS entries(entry) WHERE entry->'i'=l->'i';
     IF copies<>1 OR rate IS NULL OR rate<0 OR rate>100 OR NOT EXISTS(SELECT 1 FROM public.items WHERE item_id=iid) THEN skipped:=skipped+1; CONTINUE; END IF;
     INSERT INTO public.monster_loot(monster_id,item_id,rarity,quantity_min,quantity_max,chance,source_imported)
     VALUES(mid,iid,'Unspecified',NULL,qmax,rate,true)
     ON CONFLICT(monster_id,item_id,rarity) DO NOTHING;
     GET DIAGNOSTICS affected=ROW_COUNT; linked:=linked+affected;
   END LOOP;
 END LOOP;
 RETURN jsonb_build_object('monsters',n,'linked',linked,'reference_only',skipped);
END $$;
REVOKE ALL ON FUNCTION public.import_wiki_bestiary(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.import_wiki_bestiary(jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
