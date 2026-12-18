-- Which objects each import of a source produced, as the processor mapped them, so an integration
-- can hide or forget an import by its id without knowing the objects' ids.
CREATE TABLE geo.import_object (
    source_id UUID         NOT NULL REFERENCES profiles.data_source (id) ON DELETE CASCADE,
    import_id UUID         NOT NULL,
    -- Bounded like geo.features.object_id.
    object_id VARCHAR(255) NOT NULL,
    PRIMARY KEY (source_id, import_id, object_id)
);

-- An imported file's icons, served to whoever can read a layer or source linked to them:
-- layer_media links them to layers, source_media to connections' sources. An icon is kept once per
-- image, and each layer or source holding it is one more link.
ALTER TYPE media_usage ADD VALUE IF NOT EXISTS 'IMPORT_ICON';

CREATE TABLE source_media (
    source_id UUID NOT NULL REFERENCES profiles.data_source (id) ON DELETE CASCADE,
    media_id  UUID NOT NULL REFERENCES media_file (id) ON DELETE CASCADE,
    PRIMARY KEY (source_id, media_id)
);

-- An icon's owners are looked up by the icon alone, on every request for it, and a media file
-- deleted removes its links by it too. Both link tables' keys lead with the owner, so each needs an
-- index that leads with the media.
CREATE INDEX idx_layer_media_media_id ON layer_media (media_id);
CREATE INDEX idx_source_media_media_id ON source_media (media_id);
