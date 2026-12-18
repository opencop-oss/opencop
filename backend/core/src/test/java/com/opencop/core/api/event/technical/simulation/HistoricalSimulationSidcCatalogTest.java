// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.event.technical.simulation;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class HistoricalSimulationSidcCatalogTest {

  @Test
  void stampsEveryCodeAsTwentyDigitMilStd2525DChange1() {
    assertThat(HistoricalSimulationSidcCatalog.LIST)
        .isNotEmpty()
        .allSatisfy(sidc -> assertThat(sidc).matches("11\\d{18}"));
  }
}
