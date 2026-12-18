// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.model.connection.facility;

/**
 * What the host keeps for a connection on its integration's behalf. Archiving, deleting and moving
 * a connection to another integration run each facility's lifecycle in this order, so the first
 * facility refusing a move names the refusal.
 */
public enum ConnectionFacility {
  /** The records its extensions keep. */
  RECORDS,
  /** The Object Groups its integration created. */
  OBJECT_GROUPS,
  /** The memberships and Group Observations recorded for its objects. */
  MEMBERSHIPS,
  /** The secret entries its extensions keep, one each. */
  SECRET_ENTRIES,
  /** The work its integration asked the Connect instance running it to do. */
  TASKS,
  /** The files its integration stored. */
  FILES,
  /** Which objects each of its integration's imports produced. */
  IMPORT_RECORDS
}
