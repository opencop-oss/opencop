// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.cache;

public enum CacheChannel {
  REAL_TIME_EVENTS,
  OPENCOP_NOTIFICATIONS,
  HISTORY_EVENTS,
  WATCHBOX_ALERTS,
  /** Each committed change to a source's Object Groups, as an {@code ObjectGroupAnnouncement}. */
  OBJECT_GROUP_CHANGES
}
