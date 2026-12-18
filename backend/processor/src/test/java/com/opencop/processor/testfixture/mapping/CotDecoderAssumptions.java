// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.testfixture.mapping;

import static org.junit.jupiter.api.Assumptions.assumeTrue;

public final class CotDecoderAssumptions {

  private CotDecoderAssumptions() {}

  public static void assumeCotDecoderPresent() {
    // Check the class itself so a missing registration still fails when TAK is bundled.
    assumeTrue(
        CotDecoderAssumptions.class.getResource(
                "/com/opencop/core/sdk/integration/tak/technical/mapping/ingress/CotIngressMapperV1.class")
            != null,
        "The public source export omits the CoT decoder");
  }
}
