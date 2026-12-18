-- When a raw batch's records ask to take objects off the live map, the processor reads, once for the
-- batch, which of them are in no Object Group of their source and produced by no import of it. Both
-- tables' keys put the object last, behind the group or the import, so without these indexes each
-- read would visit every membership and import row of the source.
CREATE INDEX idx_object_group_membership_object
    ON geo.object_group_membership (source, object_id);

CREATE INDEX idx_import_object_object
    ON geo.import_object (source_id, object_id);
