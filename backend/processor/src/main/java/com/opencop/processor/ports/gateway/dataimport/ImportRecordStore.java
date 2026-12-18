// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.ports.gateway.dataimport;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.processor.business.model.dataimport.ImportRecordWrites;
import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Which objects each of a source's imports produced, as the processor mapped them. The host acts on
 * an import by its id with it, so no integration needs the objects' ids.
 */
public interface ImportRecordStore {

  /**
   * A batch's writes, given each source it writes for as the host's write guard holds it: empty
   * once it is gone. Asked for once, inside the transaction that writes them.
   */
  @FunctionalInterface
  interface BatchWrites {
    ImportRecordWrites given(Map<UUID, Optional<HeldConnection>> sources);
  }

  /** The objects the import produced, as recorded; empty for an import never recorded. */
  Set<String> objectIds(UUID sourceId, UUID importId);

  /**
   * Holds the sources through the host's write guard, in the caller's transaction when there is
   * one, so archiving one or moving it to another integration waits for the batch, and the batch
   * after it sees the change. It then writes what the batch asks given each source as held: it
   * forgets the imports named, then records the objects named. An object already recorded for an
   * import stays recorded once.
   *
   * @param sources every source the batch writes for
   * @param writes the batch's writes, given its sources as held
   */
  void recordWrites(Set<UUID> sources, BatchWrites writes);

  /** Forgets these objects of the import, and none it produced besides. */
  void forget(UUID sourceId, UUID importId, Collection<String> objectIds);
}
