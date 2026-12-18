-- Deleted Object Groups are kept as a record of the group, of who deleted it and of when, instead of
-- being removed. Every live reader skips them, so to the product a deleted group is gone, and a
-- group created again under its key is a different group, with an id of its own.

ALTER TABLE geo.object_group
    ADD COLUMN deleted_at TIMESTAMPTZ,
    ADD COLUMN deleted_by UUID REFERENCES opencop_user (id);

-- A key now names several rows over time, at most one of them not deleted: the group's own id
-- becomes the key, and the upstream key stays unique among the groups not deleted.
ALTER TABLE geo.object_group DROP CONSTRAINT pk_object_group;
ALTER TABLE geo.object_group DROP CONSTRAINT uq_object_group_id;
ALTER TABLE geo.object_group ADD CONSTRAINT pk_object_group PRIMARY KEY (id);

CREATE UNIQUE INDEX uk_object_group_source_key_live
    ON geo.object_group (source, group_key)
    WHERE deleted_at IS NULL;

COMMENT ON TABLE geo.object_group IS
    'Object Groups per source, keyed by their own id. A deleted group is kept as a record that every live read skips, so at most one group per upstream key is not deleted. Core reports their state with geo.object_group_observation.';
COMMENT ON COLUMN geo.object_group.deleted_at IS
    'When the group was deleted. A deleted group is kept as a record only: every live read skips it.';
COMMENT ON COLUMN geo.object_group.deleted_by IS
    'Who deleted the group, or null for a deletion without a user.';

-- The Object Group Revision: per source, a number that rises by one with every committed change to
-- the source's Object Groups or Memberships, so a browser holding them can tell which changes it
-- has. A source without a row is at revision 0. Like the other geo tables it is keyed by the bare
-- source id with no foreign key.
CREATE TABLE geo.object_group_revision (
    source   UUID   NOT NULL,
    revision BIGINT NOT NULL,
    CONSTRAINT pk_object_group_revision
        PRIMARY KEY (source)
);

COMMENT ON TABLE geo.object_group_revision IS
    'Per source, the revision of its Object Groups and Memberships; a source without a row is at revision 0.';
