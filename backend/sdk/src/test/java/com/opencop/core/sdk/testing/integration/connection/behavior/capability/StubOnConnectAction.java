// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.testing.integration.connection.behavior.capability;

import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchema;
import com.opencop.core.sdk.business.model.integration.connection.settings.NoConnectionSettings;
import com.opencop.core.sdk.ports.integration.connection.behavior.action.OnConnectActionContext;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.OnConnectAction;
import java.time.Duration;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.BooleanSupplier;

/** Configurable immutable on-connect action for plugin and runtime tests. */
public final class StubOnConnectAction implements OnConnectAction<NoConnectionSettings> {

  /** What the stub does with each context it runs with. */
  @FunctionalInterface
  public interface Act {
    @SuppressWarnings("java:S112")
    void act(OnConnectActionContext<NoConnectionSettings> context) throws Exception;
  }

  private final IntegrationConnectionSchema schema;
  private final String name;
  private final int order;
  private final BooleanSupplier enabled;
  private final Act act;
  private final Optional<Duration> timeLimit;
  private final Set<String> recordsRead;

  public StubOnConnectAction(IntegrationConnectionSchema schema, String name, Act act) {
    this(schema, name, 0, () -> true, act);
  }

  public StubOnConnectAction(
      IntegrationConnectionSchema schema,
      String name,
      int order,
      BooleanSupplier enabled,
      Act act) {
    this(schema, name, order, enabled, act, Optional.empty(), Set.of());
  }

  /** A stub that declares its own time limit. */
  public StubOnConnectAction(
      IntegrationConnectionSchema schema, String name, Duration timeLimit, Act act) {
    this(schema, name, 0, () -> true, act, Optional.of(timeLimit), Set.of());
  }

  private StubOnConnectAction(
      IntegrationConnectionSchema schema,
      String name,
      int order,
      BooleanSupplier enabled,
      Act act,
      Optional<Duration> timeLimit,
      Set<String> recordsRead) {
    this.schema = Objects.requireNonNull(schema, "schema");
    this.name = name;
    this.order = order;
    this.enabled = Objects.requireNonNull(enabled, "enabled");
    this.act = Objects.requireNonNull(act, "act");
    this.timeLimit = timeLimit;
    this.recordsRead = Set.copyOf(recordsRead);
  }

  /** The same action, declaring that it reads these extensions' records. */
  public StubOnConnectAction readingRecordsOf(String... extensionIds) {
    return new StubOnConnectAction(
        schema, name, order, enabled, act, timeLimit, Set.of(extensionIds));
  }

  @Override
  public Set<String> recordsRead() {
    return recordsRead;
  }

  @Override
  public IntegrationConnectionSchema schema() {
    return schema;
  }

  @Override
  public Class<NoConnectionSettings> settingsType() {
    return NoConnectionSettings.class;
  }

  @Override
  public String name() {
    return name;
  }

  @Override
  public int order() {
    return order;
  }

  @Override
  public boolean isEnabled(NoConnectionSettings settings) {
    return enabled.getAsBoolean();
  }

  @Override
  public void act(OnConnectActionContext<NoConnectionSettings> context) throws Exception {
    act.act(context);
  }

  @Override
  public Optional<Duration> timeLimit() {
    return timeLimit;
  }
}
