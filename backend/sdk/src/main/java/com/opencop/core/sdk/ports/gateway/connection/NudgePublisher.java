// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.connection;

import com.opencop.core.sdk.model.nudge.Nudge;

/** Sends the Connect instances the nudges the caller gives. */
public interface NudgePublisher {

  /**
   * Sends the nudge on its channel. Within a transaction the nudge is part of it: it goes once the
   * transaction commits, and not at all when it rolls back. Connect also polls, so a nudge that
   * never arrives only delays what it announces.
   */
  void publish(Nudge nudge);
}
