// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.model.objectgroup;

/** What creating a group does, given what the connection already holds under its key. */
public enum ObjectGroupCreation {
  /** No group has the key: a new one is made. */
  CREATE,
  /** The same group is already there: nothing changes. */
  REPEAT,
  /**
   * The group was retired, gone upstream, and comes back: it is active again, keeping what it was.
   */
  REACTIVATE
}
