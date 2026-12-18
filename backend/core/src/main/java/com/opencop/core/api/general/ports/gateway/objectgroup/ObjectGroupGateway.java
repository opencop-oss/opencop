// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.gateway.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Stores sources' Object Groups, always within one source. A group is {@code RETIRED} while the
 * data plane records its key gone upstream, and {@code ACTIVE} otherwise. That record can outlive a
 * deleted group until the data plane applies the deletion, so a group created again under the key
 * meanwhile is {@code RETIRED} at first. The data plane keeps Memberships and those records; this
 * gateway only clears a source's wholesale, when it is archived or its connection moves to another
 * integration.
 *
 * <p>A deleted group is kept only as a record: every read here, and the count, skips it.
 */
public interface ObjectGroupGateway {

  Optional<ObjectGroup> find(UUID sourceId, String key);

  /** Every group of the source, in key order. */
  List<ObjectGroup> list(UUID sourceId);

  /** Every group of each source, in key order; a source without groups is absent. */
  Map<UUID, List<ObjectGroup>> listAll(Collection<UUID> sourceIds);

  long count(UUID sourceId);

  boolean existsFor(UUID sourceId);

  /**
   * Joins the caller's transaction.
   *
   * @param userId who created it, or null for a write without a user
   */
  ObjectGroup create(UUID sourceId, String key, String name, boolean locked, UUID userId);

  /**
   * Joins the caller's transaction.
   *
   * @param userId who renamed it, or null for a write without a user
   */
  ObjectGroup rename(UUID sourceId, String key, String name, UUID userId);

  /**
   * Records who brought a retired group back, keeping everything else it was. It stays {@code
   * RETIRED} here until the data plane forgets it was gone upstream. Joins the caller's
   * transaction.
   *
   * @param userId who reactivated it, or null for a write without a user
   */
  ObjectGroup reactivate(UUID sourceId, String key, UUID userId);

  /**
   * Marks the group deleted, keeping it as a record of who deleted it and when. No read sees it
   * again, and its key can be created again as a new group. What the data plane recorded of it is
   * the data plane's to forget. Joins the caller's transaction.
   *
   * @param userId who deleted it, or null for a write without a user
   */
  void delete(UUID sourceId, String key, UUID userId);

  /** Removes which objects belong to the source's groups, keeping the groups. */
  void deleteMemberships(UUID sourceId);

  /** Removes every record the data plane keeps of the source's groups gone upstream. */
  void deleteObservations(UUID sourceId);
}
