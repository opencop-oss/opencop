// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.ports.gateway.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.websocket.business.model.objectgroup.ObjectGroupSnapshot;

/** Encodes Object Group frames for the event topic's wire format. */
public interface ObjectGroupFrameEncoder {

  /** The payload of a snapshot frame, sent whole as its first and last part. */
  byte[] snapshot(ObjectGroupSnapshot snapshot);

  /** The payload of a changes frame: the announcement's revision and its operations, in order. */
  byte[] changes(ObjectGroupAnnouncement announcement);
}
