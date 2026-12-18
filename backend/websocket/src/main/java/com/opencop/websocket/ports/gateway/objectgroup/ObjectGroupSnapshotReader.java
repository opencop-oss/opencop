// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.ports.gateway.objectgroup;

import com.opencop.websocket.business.model.objectgroup.ObjectGroupSnapshot;
import java.util.UUID;

/** Reads a source's Object Groups and Memberships as they stand, consistently with its revision. */
public interface ObjectGroupSnapshotReader {

  /**
   * The source's snapshot, at its current revision. A source without groups, or any other
   * subscribable id such as a layer's, has an empty snapshot; its revision is 0 until a change is
   * recorded for it.
   */
  ObjectGroupSnapshot read(UUID sourceId);
}
