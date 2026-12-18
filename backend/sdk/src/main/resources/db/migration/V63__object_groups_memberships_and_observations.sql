-- Object Groups: the named groups of objects a source has, shown and hidden together on the map, and
-- which objects belong to them.
--
-- Like the other geo tables these are keyed by the bare source id with no foreign key, so the same
-- shape serves data sources and layers.
--
-- Nothing here names a specific integration.

-- 1. The groups. Core keeps them as the source's own data; an integration creates them through its
-- connection extension. Archiving a source keeps its groups.
CREATE TABLE geo.object_group (
    id          UUID         NOT NULL DEFAULT gen_random_uuid(),
    source      UUID         NOT NULL,
    group_key   VARCHAR(255) NOT NULL,
    name        VARCHAR(255) NOT NULL,
    locked      BOOLEAN      NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  UUID         REFERENCES opencop_user (id),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by  UUID         REFERENCES opencop_user (id),
    CONSTRAINT pk_object_group
        PRIMARY KEY (source, group_key),
    CONSTRAINT uq_object_group_id
        UNIQUE (id)
);

CREATE TRIGGER trg_object_group_touch
    BEFORE UPDATE ON geo.object_group
    FOR EACH ROW
    EXECUTE FUNCTION profiles.touch_updated_at();

COMMENT ON TABLE geo.object_group IS
    'Object Groups per source, keyed by their upstream key; Core reports their state with geo.object_group_observation.';
COMMENT ON COLUMN geo.object_group.id IS
    'The group''s own id, given when it is created and never reused: a group created again after a delete gets a new one.';
COMMENT ON COLUMN geo.object_group.locked IS
    'Only the integration that created a locked group may rename or delete it.';

-- 2. Memberships: which objects of a source belong to which of its groups, by group key.
--
-- A source's ingress mapper reports objects joining and leaving groups; the processor records them
-- here in the source's order. This is the only record of memberships: objects do not carry their
-- groups. A membership can exist before its object has been seen, and before Core holds its group.
-- Ending a group removes its memberships and leaves its objects as they are. Archiving a source
-- removes them. Every read and write goes by the primary key or a prefix of it: by source, by
-- source and group, or by one membership.
CREATE TABLE geo.object_group_membership (
    source     UUID         NOT NULL,
    group_key  VARCHAR(255) NOT NULL,
    object_id  VARCHAR(255) NOT NULL,
    CONSTRAINT pk_object_group_membership
        PRIMARY KEY (source, group_key, object_id)
);

COMMENT ON TABLE geo.object_group_membership IS
    'Object Group memberships per source, the only record of them; objects do not carry their groups.';

-- 3. What the data plane last saw of a group upstream, kept apart from the group itself: the
-- processor writes it, and Core reads it to report a group gone upstream as RETIRED.
CREATE TABLE geo.object_group_observation (
    source           UUID         NOT NULL,
    group_key        VARCHAR(255) NOT NULL,
    gone_upstream_at TIMESTAMPTZ  NOT NULL,
    CONSTRAINT pk_object_group_observation
        PRIMARY KEY (source, group_key)
);

COMMENT ON TABLE geo.object_group_observation IS
    'Object Groups the data plane saw gone upstream, per source; a group observed gone is RETIRED.';
