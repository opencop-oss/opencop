// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import java.util.stream.Stream;

/**
 * The keys and names every refusal of Object Group text is checked against, shared by the host's
 * Object Group port and mappers' Group Changes so both refuse exactly the same.
 */
public final class ObjectGroupTextCases {

  /** As long as the host stores. */
  public static final String LONGEST = "k".repeat(ObjectGroupText.MAX_LENGTH);

  /** Upstream identifiers taken as they are, untrimmed, with a tab a key may hold. */
  public static final String UNTRIMMED_WITH_TAB = " alpha\tbravo ";

  private ObjectGroupTextCases() {}

  /** Refused as keys and as names alike. */
  public static Stream<String> refusedKeys() {
    return Stream.of(null, "", "   ", LONGEST + "k", "alpha\u0000");
  }

  /** Accepted as keys, refused as names only. */
  public static Stream<String> controlCharacters() {
    return Stream.of("alpha\tbravo", "alpha\nbravo", "alpha\u007Fbravo", "alpha\u0085bravo");
  }
}
