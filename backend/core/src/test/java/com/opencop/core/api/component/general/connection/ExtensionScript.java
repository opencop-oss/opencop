// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.general.connection;

import com.opencop.core.sdk.business.model.integration.connection.settings.NoConnectionSettings;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionContext;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import com.opencop.core.sdk.ports.integration.connection.extension.ManagingExtensionContext;

/**
 * What the fixture extension runs in its script operations, set by the test: several store calls in
 * one invocation, with the test's own committed changes between them, in an operation that manages
 * the connection or in one that only reads.
 */
final class ExtensionScript {

  @FunctionalInterface
  interface Steps {
    void run(ManagingExtensionContext<NoConnectionSettings> context)
        throws ConnectionExtensionException;
  }

  @FunctionalInterface
  interface ReadingSteps {
    void run(ConnectionExtensionContext<NoConnectionSettings> context)
        throws ConnectionExtensionException;
  }

  private static final Steps NOTHING = _ -> {};
  private static final ReadingSteps NOTHING_READ = _ -> {};

  private volatile Steps steps = NOTHING;
  private volatile ReadingSteps readingSteps = NOTHING_READ;

  void set(Steps steps) {
    this.steps = steps;
  }

  void setReading(ReadingSteps steps) {
    this.readingSteps = steps;
  }

  void run(ManagingExtensionContext<NoConnectionSettings> context)
      throws ConnectionExtensionException {
    steps.run(context);
  }

  void runReading(ConnectionExtensionContext<NoConnectionSettings> context)
      throws ConnectionExtensionException {
    readingSteps.run(context);
  }

  void reset() {
    steps = NOTHING;
    readingSteps = NOTHING_READ;
  }
}
