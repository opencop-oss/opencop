// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.media;

import com.opencop.core.sdk.model.media.IconOwner;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.ports.gateway.media.IconOwners;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Reads an imported file's icon's owners from the links {@link ZipImportIcons} writes: layers from
 * {@code layer_media}, sources from {@code source_media}. Only media kept as an imported file's
 * icon has any, so no other media is ever served as one.
 */
public final class JdbcIconOwners implements IconOwners {

  private final JdbcTemplate jdbc;

  public JdbcIconOwners(JdbcTemplate jdbc) {
    this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
  }

  @Override
  public List<IconOwner> of(UUID mediaId) {
    var owners = new ArrayList<IconOwner>();
    owners.addAll(
        jdbc.query(
            """
            SELECT lm.layer_id FROM layer_media lm JOIN media_attachment a ON a.id = lm.media_id
            WHERE lm.media_id = ? AND a.usage = CAST(? AS media_usage)
            """,
            (row, _) -> new IconOwner.Layer(row.getObject(1, UUID.class)),
            mediaId,
            MediaUsage.IMPORT_ICON.name()));
    owners.addAll(
        jdbc.query(
            """
            SELECT sm.source_id FROM source_media sm JOIN media_attachment a ON a.id = sm.media_id
            WHERE sm.media_id = ? AND a.usage = CAST(? AS media_usage)
            """,
            (row, _) -> new IconOwner.Source(row.getObject(1, UUID.class)),
            mediaId,
            MediaUsage.IMPORT_ICON.name()));
    return owners;
  }
}
