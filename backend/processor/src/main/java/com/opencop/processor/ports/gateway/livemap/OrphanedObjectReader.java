// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.ports.gateway.livemap;

import com.opencop.processor.business.model.livemap.OrphanedObjects;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Reads which of the objects a raw batch's records asked to hide may leave the live map, once the
 * batch's memberships and imports are committed.
 */
public interface OrphanedObjectReader {

  /**
   * Of the objects asked, those in no Object Group of their source and produced by no import of it,
   * each with its latest stored revision: in one read, however many sources and objects are asked.
   *
   * @param asked the objects asked, by source
   * @return the orphaned objects, by source; a source with none is left out
   */
  Map<UUID, OrphanedObjects> orphaned(Map<UUID, Set<String>> asked);
}
