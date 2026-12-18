-- A connection's stored setup is always a JSON object. A row holding anything else, such as JSON
-- null, cannot be loaded, and reads leave it out. Added NOT VALID so rows from before are not
-- checked and the migration cannot fail on them; every row written from now on is. An archived
-- row is exempt, so such a connection can still be archived. A later migration can VALIDATE the
-- constraint once no such row is left.
ALTER TABLE profiles.data_source
    ADD CONSTRAINT ck_data_source_connection_spec_object
    CHECK (jsonb_typeof(connection_spec) = 'object' OR archived_at IS NOT NULL)
    NOT VALID;
