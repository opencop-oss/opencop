// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.connector;

import com.opencop.core.sdk.business.model.integration.connection.settings.SettingsOverrides;
import com.opencop.core.sdk.model.datasource.SocketDataSource;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * A socket source as Connect should run it: its desired row together with the integration settings
 * overrides and the extension records it stores. Only a read that loads both can build one, so
 * empty {@code overrides} always means the connection overrides nothing, and empty {@code records}
 * that its integration keeps nothing on it.
 *
 * @param overrides the overrides the source stores, empty when it overrides nothing
 * @param records the records its integration's extensions keep on it
 */
public record DesiredSocketSource(
    SocketDataSource source, Optional<SettingsOverrides> overrides, List<ExtensionRecord> records) {

  public DesiredSocketSource {
    Objects.requireNonNull(source, "source");
    Objects.requireNonNull(overrides, "overrides");
    records = List.copyOf(Objects.requireNonNull(records, "records"));
  }

  public UUID id() {
    return source.id();
  }
}
