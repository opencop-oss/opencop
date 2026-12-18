// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

/** Whether an Object Group still exists upstream. */
public enum ObjectGroupState {
  /** The upstream group exists, as far as the data plane last saw. */
  ACTIVE,
  /**
   * The data plane saw the upstream group gone. Its objects no longer belong to it, and joins to it
   * are not recorded until its integration creates it again.
   */
  RETIRED;

  /**
   * A held group's state.
   *
   * @param goneUpstream whether the data plane recorded the upstream group gone
   */
  public static ObjectGroupState of(boolean goneUpstream) {
    if (goneUpstream) {
      return RETIRED;
    }
    return ACTIVE;
  }
}
