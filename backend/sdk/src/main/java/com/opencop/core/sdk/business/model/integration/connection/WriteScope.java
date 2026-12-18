// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection;

import java.util.Objects;
import java.util.UUID;

/**
 * A part of a connection's facilities whose writes check what is stored before they write, and so
 * run one at a time: the records one extension keeps on the connection, or its Object Groups.
 * Writes to other parts, or to other connections, do not wait for them.
 *
 * @param name names the part among the connection's
 */
public record WriteScope(String name) {

  /** The connection's Object Groups, whose limit is exact and whose changes queue in order. */
  public static final WriteScope OBJECT_GROUPS = new WriteScope("object-groups");

  public WriteScope {
    Objects.requireNonNull(name, "name");
  }

  /** The records an extension keeps on the connection, checked by revision and count. */
  public static WriteScope records(String extensionId) {
    return new WriteScope("records/" + Objects.requireNonNull(extensionId, "extensionId"));
  }

  /** Names this scope of the connection among every connection's. */
  public String key(UUID sourceId) {
    return sourceId + "/" + name;
  }
}
