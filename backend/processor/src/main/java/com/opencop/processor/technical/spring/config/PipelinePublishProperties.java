// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Per-object partition keying for the mapped and validated publish hops, from both the raw and the
 * BYOD mapping stages. Default on.
 *
 * <p>Turning this off is the operational kill switch: both hops revert to key-less spread
 * publishing (the pre-keying placement, safe from hot partitions by construction), at the cost of
 * the per-object delivery-order guarantee for connections and conforming BYOD producers. Core's
 * broadcasts onto the mapped topic stay keyed either way. Object Group memberships are recorded at
 * the raw stage, before either hop, so the switch does not affect them. With the switch off,
 * Watchbox detection relies solely on its order-tolerant fold; watch the engine's {@code
 * stale_dropped_transition} fold outcome meanwhile — sustained movement there is the cost being
 * paid.
 */
@ConfigurationProperties("opencop.pipeline.publish")
public class PipelinePublishProperties {

  private boolean keyed = true;

  public boolean isKeyed() {
    return keyed;
  }

  public void setKeyed(boolean keyed) {
    this.keyed = keyed;
  }
}
