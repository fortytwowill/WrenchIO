CREATE OR REPLACE FUNCTION public.prevent_asset_cycle() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
        has_cycle BOOLEAN;
        BEGIN
        -- A parent that stays the same adds no link, so it cannot close a loop.
        IF TG_OP = 'UPDATE' AND NEW.parent_asset_id IS NOT DISTINCT FROM OLD.parent_asset_id THEN
        RETURN NEW;
        END IF;

        -- One move at a time in a company: a second one waits here, then sees the first. The parent of a
        -- child company's record may be in another company. Nothing is below a new row, so it needs no lock.
        IF TG_OP = 'UPDATE' THEN
        PERFORM pg_advisory_xact_lock(hashtext('asset_parent'), c.company_id::integer)
        FROM (SELECT NEW.company_id
              UNION
              SELECT company_id FROM asset WHERE id = NEW.parent_asset_id
              ORDER BY 1) c;
        END IF;

        -- UNION drops rows it has seen, so a loop stored earlier ends the walk.
        WITH RECURSIVE chain AS (SELECT id, parent_asset_id
                                 FROM asset
                                 WHERE id = NEW.parent_asset_id
                                 UNION
                                 SELECT a.id, a.parent_asset_id
                                 FROM asset a
                                          JOIN chain c ON a.id = c.parent_asset_id)
        SELECT NEW.id = NEW.parent_asset_id OR EXISTS (SELECT 1 FROM chain WHERE id = NEW.id)
        INTO has_cycle;

        IF
        has_cycle THEN
        RAISE EXCEPTION 'Circular reference detected for asset %', NEW.id;
        END IF;

        RETURN NEW;
        END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.prevent_location_cycle() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
        has_cycle BOOLEAN;
        BEGIN
        -- A parent that stays the same adds no link, so it cannot close a loop.
        IF TG_OP = 'UPDATE' AND NEW.parent_location_id IS NOT DISTINCT FROM OLD.parent_location_id THEN
        RETURN NEW;
        END IF;

        -- One move at a time in a company: a second one waits here, then sees the first. The parent of a
        -- child company's record may be in another company. Nothing is below a new row, so it needs no lock.
        IF TG_OP = 'UPDATE' THEN
        PERFORM pg_advisory_xact_lock(hashtext('location_parent'), c.company_id::integer)
        FROM (SELECT NEW.company_id
              UNION
              SELECT company_id FROM location WHERE id = NEW.parent_location_id
              ORDER BY 1) c;
        END IF;

        -- UNION drops rows it has seen, so a loop stored earlier ends the walk.
        WITH RECURSIVE chain AS (SELECT id, parent_location_id
                                 FROM location
                                 WHERE id = NEW.parent_location_id
                                 UNION
                                 SELECT a.id, a.parent_location_id
                                 FROM location a
                                          JOIN chain c ON a.id = c.parent_location_id)
        SELECT NEW.id = NEW.parent_location_id OR EXISTS (SELECT 1 FROM chain WHERE id = NEW.id)
        INTO has_cycle;

        IF
        has_cycle THEN
        RAISE EXCEPTION 'Circular reference detected for location %', NEW.id;
        END IF;

        RETURN NEW;
        END;
$$;
