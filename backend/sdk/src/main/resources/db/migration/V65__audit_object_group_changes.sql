-- A data source's Object Groups created, renamed, deleted or reactivated by its integration on a
-- user's behalf. One operation for all four, as with MEMBERS_CHANGED and MAPPER_CHANGED: the row's
-- change says which happened to which group.
ALTER TABLE audit.audit_history
    DROP CONSTRAINT audit_history_operation,
    ADD CONSTRAINT audit_history_operation CHECK (
        operation IN (
            -- lifecycle. UNARCHIVE exists only for layers: nothing in the product lets a user
            -- restore an archived resource, but a layer archive whose cache eviction fails is
            -- undone after it committed, and that second state change leaves its own row.
            'CREATE', 'PATCH', 'ARCHIVE', 'UNARCHIVE', 'DELETE', 'SETUP_REPLACED',
            'CONNECT', 'DISCONNECT',
            -- relationships
            'MEMBERS_CHANGED', 'USER_GROUPS_CHANGED', 'LAYERS_CHANGED',
            'DATA_SOURCES_CHANGED', 'MAPPER_CHANGED', 'OBJECT_GROUPS_CHANGED',
            -- clone and merge
            'CLONED_TO', 'CREATED_FROM_CLONE', 'MERGED_FROM', 'MERGED_INTO',
            -- data movement
            'EXPORTED', 'IMPORT_REQUESTED'
        )
    ),
    DROP CONSTRAINT audit_history_data_source_operations,
    ADD CONSTRAINT audit_history_data_source_operations CHECK (
        entity_type <> 'DATA_SOURCE' OR operation IN (
            'CREATE', 'PATCH', 'SETUP_REPLACED', 'MAPPER_CHANGED',
            'CONNECT', 'DISCONNECT',
            'MEMBERS_CHANGED', 'LAYERS_CHANGED', 'OBJECT_GROUPS_CHANGED',
            'ARCHIVE', 'EXPORTED'
        )
    );
