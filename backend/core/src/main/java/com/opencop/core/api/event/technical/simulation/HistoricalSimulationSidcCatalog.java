// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.event.technical.simulation;

import java.util.List;

/**
 * Small, hand-picked subset of SIDC strings used by {@link HistoricalSimulationService}. Covers the
 * four main affiliations (friend, hostile, neutral, unknown) and a few entity types so the
 * generated dataset renders as visually varied symbols on the map.
 *
 * <p>Codes use version {@code 11}, MIL-STD-2525D change 1. Version {@code 10} is shared by 2525D
 * and APP-6D, and the web renderer can read it as APP-6D; {@code 11} is unambiguous. A larger SIDC
 * list lives in the test sources ({@code SimulationTest.SIDC_LIST}) — that one is intentionally not
 * depended on here to keep the production simulation path independent of test code.
 */
final class HistoricalSimulationSidcCatalog {

  private HistoricalSimulationSidcCatalog() {}

  static final List<String> LIST =
      List.of(
          // Friend (3) — infantry / observer / aviation composite
          "11031000001211000000",
          "11031000001212000000",
          "11031000001207000000",
          // Hostile (6) — infantry / observer / aviation composite
          "11061000001211000000",
          "11061000001212000000",
          "11061000001207000000",
          // Neutral (4) — infantry / observer / aviation composite
          "11041000001211000000",
          "11041000001212000000",
          "11041000001207000000",
          // Unknown (1) — infantry / observer / aviation composite
          "11011000001211000000",
          "11011000001212000000",
          "11011000001207000000");
}
