// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.testing.integration.connection.behavior.capability;

import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchema;
import com.opencop.core.sdk.business.model.integration.connection.settings.NoConnectionSettings;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.ConnectionTaskHandler;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskContext;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.TaskKind;
import java.time.Duration;
import java.util.Objects;
import java.util.Optional;
import java.util.OptionalInt;
import java.util.function.BooleanSupplier;

/** Configurable immutable task handler for plugin and runtime tests. */
public final class StubTaskHandler
    implements ConnectionTaskHandler<NoConnectionSettings, StubTaskHandler.Payload> {

  /**
   * What a stub task carries: work named by its name, or as unnamed without one.
   *
   * @param n a number a test checks arrives
   */
  public record Payload(String name, Integer n) {

    private static final String UNNAMED = "unnamed";

    String dedupeKey() {
      return name == null ? UNNAMED : name;
    }
  }

  /** What the stub does with each attempt, or once it gives up. */
  @FunctionalInterface
  public interface Run {
    @SuppressWarnings("java:S112")
    void run(ConnectionTaskContext<NoConnectionSettings> context, Payload payload) throws Exception;
  }

  /** What the stub does once it gives up, told how the last attempt failed. */
  @FunctionalInterface
  public interface GiveUp {
    @SuppressWarnings("java:S112")
    void giveUp(
        ConnectionTaskContext<NoConnectionSettings> context, Payload payload, Throwable lastFailure)
        throws Exception;
  }

  private static final GiveUp NOTHING_ON_GIVE_UP = (_, _, _) -> {};

  private final IntegrationConnectionSchema schema;
  private final TaskKind<Payload> kind;
  private final BooleanSupplier enabled;
  private final Run run;
  private final GiveUp giveUp;
  private final Optional<Duration> timeLimit;
  private final OptionalInt maxAttempts;

  public StubTaskHandler(IntegrationConnectionSchema schema, String kind, Run run) {
    this(
        schema,
        kind(kind),
        () -> true,
        run,
        NOTHING_ON_GIVE_UP,
        Optional.empty(),
        OptionalInt.empty());
  }

  /** A kind of stub task, as a stub handler of that name runs it. */
  public static TaskKind<Payload> kind(String name) {
    return TaskKind.of(name, Payload.class, Payload::dedupeKey);
  }

  private StubTaskHandler(
      IntegrationConnectionSchema schema,
      TaskKind<Payload> kind,
      BooleanSupplier enabled,
      Run run,
      GiveUp giveUp,
      Optional<Duration> timeLimit,
      OptionalInt maxAttempts) {
    this.schema = Objects.requireNonNull(schema, "schema");
    this.kind = kind;
    this.enabled = Objects.requireNonNull(enabled, "enabled");
    this.run = Objects.requireNonNull(run, "run");
    this.giveUp = Objects.requireNonNull(giveUp, "giveUp");
    this.timeLimit = timeLimit;
    this.maxAttempts = maxAttempts;
  }

  /** The same handler, enabled only while the supplier says so. */
  public StubTaskHandler enabledWhen(BooleanSupplier enabled) {
    return new StubTaskHandler(schema, kind, enabled, run, giveUp, timeLimit, maxAttempts);
  }

  /** The same handler, running the given step once its task's last attempt failed. */
  public StubTaskHandler givingUpWith(Run giveUp) {
    return givingUpWith((context, payload, _) -> giveUp.run(context, payload));
  }

  /** The same handler, running the given step, told why, once its task's last attempt failed. */
  public StubTaskHandler givingUpWith(GiveUp giveUp) {
    return new StubTaskHandler(schema, kind, enabled, run, giveUp, timeLimit, maxAttempts);
  }

  /** The same handler, declaring its own time limit. */
  public StubTaskHandler limitedTo(Duration timeLimit) {
    return new StubTaskHandler(
        schema, kind, enabled, run, giveUp, Optional.of(timeLimit), maxAttempts);
  }

  /** The same handler, declaring its own maximum attempt count. */
  public StubTaskHandler attemptedAtMost(int maxAttempts) {
    return new StubTaskHandler(
        schema, kind, enabled, run, giveUp, timeLimit, OptionalInt.of(maxAttempts));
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
  public boolean isEnabled(NoConnectionSettings settings) {
    return enabled.getAsBoolean();
  }

  @Override
  public TaskKind<Payload> kind() {
    return kind;
  }

  @Override
  public void run(ConnectionTaskContext<NoConnectionSettings> context, Payload payload)
      throws Exception {
    run.run(context, payload);
  }

  @Override
  public void giveUp(
      ConnectionTaskContext<NoConnectionSettings> context, Payload payload, Throwable lastFailure)
      throws Exception {
    giveUp.giveUp(context, payload, lastFailure);
  }

  @Override
  public Optional<Duration> timeLimit() {
    return timeLimit;
  }

  @Override
  public OptionalInt maxAttempts() {
    return maxAttempts;
  }
}
