// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.registry.integration.connection.behavior;

import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchema;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.StableKeySyntax;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan.IdleMessageAction;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan.MessageAction;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan.OnConnectActionStep;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan.RecurringAction;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan.TaskHandlerStep;
import com.opencop.core.sdk.ports.integration.connection.behavior.ConnectionBehaviorContribution;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.ConnectionTaskHandler;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.OnConnectAction;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.OnConnectBehavior;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.ReceiveIdleMessageBehavior;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.ReceiveIdleReconnectBehavior;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.RecurringBehavior;
import com.opencop.core.sdk.ports.integration.connection.behavior.message.MessageProducingBehavior;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Validates registered connection behavior beans and compiles their applicable capabilities.
 *
 * <p>The registry is immutable after construction and safe for concurrent plan compilation. It
 * hides contribution collection, ordering, and execution-value assembly behind one lookup.
 * Construction rejects duplicate integration keys, orphan contributions, duplicate names,
 * duplicated task kinds, and multiple receive-idle message or reconnect capabilities for one
 * connection schema. These singular-capability checks happen before contribution enablement is
 * evaluated.
 */
public final class ConnectionBehaviorRegistry {

  private static final Comparator<IndexedContribution> CONTRIBUTION_ORDER =
      Comparator.comparingInt(IndexedContribution::order).thenComparing(IndexedContribution::name);

  private final Map<IntegrationKey, IntegrationConnectionSchema> schemas;
  private final Map<IntegrationKey, List<IndexedContribution>> contributionsBySchema;
  private final Set<String> extensionsReadByActions;

  /**
   * Creates an immutable registry from the connection schema and contribution bean lists supplied
   * by dependency injection.
   *
   * @throws IllegalArgumentException when schema ownership, naming, or multiplicity is invalid
   */
  public ConnectionBehaviorRegistry(
      List<IntegrationConnectionSchema> schemas,
      List<? extends ConnectionBehaviorContribution<?>> contributions) {
    Objects.requireNonNull(schemas, "schemas");
    Objects.requireNonNull(contributions, "contributions");
    this.schemas = registered(schemas);
    var bySchema = bySchema(contributions);
    bySchema.forEach(ConnectionBehaviorRegistry::requireConsistent);
    this.contributionsBySchema = ordered(bySchema);
    this.extensionsReadByActions = readByActions(contributions);
  }

  /**
   * The extensions whose records some registered on-connect action reads: the only records the host
   * needs to lend actions and follow for changes.
   */
  public Set<String> extensionsReadByActions() {
    return extensionsReadByActions;
  }

  /**
   * Compiles all applicable capabilities for one registered connection schema from that
   * connection's effective settings.
   *
   * <p>Applicability is evaluated once per contribution. Applicable contributions are ordered by
   * ascending order then name, and all resolved factories, delays, and thresholds are validated by
   * the returned immutable plan.
   *
   * @throws IllegalArgumentException when the schema is unknown, a contribution reads another
   *     settings type, or a resolved value is invalid
   */
  public ConnectionBehaviorPlan planFor(IntegrationConnectionSchema schema, Object settings) {
    Objects.requireNonNull(settings, "settings");
    var key = IntegrationKey.from(schema);
    if (!schemas.containsKey(key)) {
      throw new IllegalArgumentException("Unknown connection schema: " + key);
    }

    var accumulator = new PlanAccumulator();
    for (IndexedContribution indexed : contributionsBySchema.getOrDefault(key, List.of())) {
      accumulator.add(indexed.name(), indexed.contribution(), settings);
    }
    return accumulator.toPlan();
  }

  /** Resolves one exact registered connection schema from a persisted reference. */
  public Optional<IntegrationConnectionSchema> find(
      IntegrationConnectionSchemaReference reference) {
    Objects.requireNonNull(reference, "reference");
    return Optional.ofNullable(
        schemas.get(new IntegrationKey(reference.integrationId(), reference.schemaVersion())));
  }

  private static final class PlanAccumulator {

    private final List<MessageAction> onConnect = new ArrayList<>();
    private final List<OnConnectActionStep> onConnectActions = new ArrayList<>();
    private final List<RecurringAction> recurring = new ArrayList<>();
    private final Map<String, TaskHandlerStep> taskHandlers = new HashMap<>();
    private IdleMessageAction idleMessage;
    private Duration reconnectAfterIdle;

    /** Captures the contribution's settings type so every resolved value reads typed settings. */
    private <S> void add(
        String name, ConnectionBehaviorContribution<S> contribution, Object rawSettings) {
      var settings = typedSettings(name, contribution, rawSettings);
      if (!contribution.isEnabled(settings)) {
        return;
      }
      MessageAction message = null;
      if (contribution instanceof OnConnectBehavior<S> onConnectBehavior) {
        message = messageAction(name, onConnectBehavior, settings);
        onConnect.add(message);
      }
      if (contribution instanceof OnConnectAction<S> action) {
        onConnectActions.add(new OnConnectActionStep(name, action, settings));
      }
      if (contribution instanceof RecurringBehavior<S> recurringBehavior) {
        message = message == null ? messageAction(name, recurringBehavior, settings) : message;
        recurring.add(new RecurringAction(message, recurringBehavior.delay(settings)));
      }
      if (contribution instanceof ReceiveIdleMessageBehavior<S> receiveIdleMessageBehavior) {
        message =
            message == null ? messageAction(name, receiveIdleMessageBehavior, settings) : message;
        idleMessage =
            new IdleMessageAction(message, receiveIdleMessageBehavior.idleThreshold(settings));
      }
      if (contribution instanceof ReceiveIdleReconnectBehavior<S> reconnectBehavior) {
        reconnectAfterIdle = reconnectBehavior.reconnectAfterIdle(settings);
      }
      if (contribution instanceof ConnectionTaskHandler<S, ?> handler) {
        taskHandlers.put(handler.kind().name(), new TaskHandlerStep(name, handler, settings));
      }
    }

    private ConnectionBehaviorPlan toPlan() {
      var plan =
          new ConnectionBehaviorPlan(
              onConnect,
              onConnectActions,
              recurring,
              Optional.ofNullable(idleMessage),
              Optional.ofNullable(reconnectAfterIdle),
              taskHandlers);
      return plan.isEmpty() ? ConnectionBehaviorPlan.empty() : plan;
    }

    private static <S> S typedSettings(
        String name, ConnectionBehaviorContribution<S> contribution, Object settings) {
      var settingsType = contribution.settingsType();
      if (!settingsType.isInstance(settings)) {
        throw new IllegalArgumentException(
            "Behavior '"
                + name
                + "' reads "
                + settingsType.getName()
                + " settings, not "
                + settings.getClass().getName());
      }
      return settingsType.cast(settings);
    }

    private static <S> MessageAction messageAction(
        String name, MessageProducingBehavior<S> behavior, S settings) {
      return new MessageAction(name, behavior.messageFactory(settings));
    }
  }

  private static Map<IntegrationKey, IntegrationConnectionSchema> registered(
      List<IntegrationConnectionSchema> schemas) {
    var registered = new HashMap<IntegrationKey, IntegrationConnectionSchema>();
    for (var schema : schemas) {
      var key = IntegrationKey.from(schema);
      if (registered.putIfAbsent(key, schema) != null) {
        throw new IllegalArgumentException("Duplicate connection schema: " + key);
      }
    }
    return Map.copyOf(registered);
  }

  /** Each contribution under its schema, which must be registered. */
  private Map<IntegrationKey, List<ConnectionBehaviorContribution<?>>> bySchema(
      List<? extends ConnectionBehaviorContribution<?>> contributions) {
    var bySchema = new HashMap<IntegrationKey, List<ConnectionBehaviorContribution<?>>>();
    for (ConnectionBehaviorContribution<?> contribution : contributions) {
      Objects.requireNonNull(contribution, "contribution");
      var key = IntegrationKey.from(contribution.schema());
      if (!schemas.containsKey(key)) {
        throw new IllegalArgumentException(
            "Unregistered connection schema for contribution: " + key);
      }
      bySchema.computeIfAbsent(key, _ -> new ArrayList<>()).add(contribution);
    }
    return bySchema;
  }

  /**
   * One schema's contributions: each uniquely named, at most one of each receive-idle capability,
   * and one task handler per kind. These checks come before any contribution is enabled.
   */
  private static void requireConsistent(
      IntegrationKey key, List<ConnectionBehaviorContribution<?>> owned) {
    requireUnique(key, "behavior name", owned.stream().map(each -> requireName(each.name())));
    requireAtMostOne(
        key, owned, ReceiveIdleMessageBehavior.class, "receive-idle message capabilities");
    requireAtMostOne(
        key, owned, ReceiveIdleReconnectBehavior.class, "receive-idle reconnect capabilities");
    requireUnique(
        key,
        "task kind",
        owned.stream()
            .filter(ConnectionTaskHandler.class::isInstance)
            .map(handler -> ((ConnectionTaskHandler<?, ?>) handler).kind().name()));
  }

  private static void requireUnique(IntegrationKey key, String what, Stream<String> values) {
    var seen = new HashSet<String>();
    values.forEach(
        value -> {
          if (!seen.add(value)) {
            throw new IllegalArgumentException(
                "Duplicate " + what + " '" + value + "' for connection schema: " + key);
          }
        });
  }

  private static void requireAtMostOne(
      IntegrationKey key,
      List<ConnectionBehaviorContribution<?>> owned,
      Class<?> capability,
      String what) {
    if (owned.stream().filter(capability::isInstance).count() > 1) {
      throw new IllegalArgumentException("Multiple " + what + " for connection schema: " + key);
    }
  }

  /** Each schema's contributions in the order its plan applies them: by order, then name. */
  private static Map<IntegrationKey, List<IndexedContribution>> ordered(
      Map<IntegrationKey, List<ConnectionBehaviorContribution<?>>> bySchema) {
    var ordered = new HashMap<IntegrationKey, List<IndexedContribution>>();
    bySchema.forEach(
        (key, owned) ->
            ordered.put(
                key,
                owned.stream()
                    .map(each -> new IndexedContribution(each, each.name(), each.order()))
                    .sorted(CONTRIBUTION_ORDER)
                    .toList()));
    return Map.copyOf(ordered);
  }

  private static Set<String> readByActions(
      List<? extends ConnectionBehaviorContribution<?>> contributions) {
    return contributions.stream()
        .filter(OnConnectAction.class::isInstance)
        .flatMap(action -> ((OnConnectAction<?>) action).recordsRead().stream())
        .map(ConnectionBehaviorRegistry::requireExtensionId)
        .collect(Collectors.toUnmodifiableSet());
  }

  private record IndexedContribution(
      ConnectionBehaviorContribution<?> contribution, String name, int order) {}

  private static String requireName(String name) {
    if (name == null || name.isBlank()) {
      throw new IllegalArgumentException("Behavior name must not be blank");
    }
    return name;
  }

  private static String requireExtensionId(String extensionId) {
    if (!StableKeySyntax.isValid(extensionId)) {
      throw new IllegalArgumentException(
          "An action reads records of an extension id that is not "
              + StableKeySyntax.DESCRIPTION
              + ": "
              + extensionId);
    }
    return extensionId;
  }

  private record IntegrationKey(UUID id, int schemaVersion) {

    private IntegrationKey {
      Objects.requireNonNull(id, "integration.id");
      if (schemaVersion <= 0) {
        throw new IllegalArgumentException("integration.schemaVersion must be positive");
      }
    }

    private static IntegrationKey from(IntegrationConnectionSchema schema) {
      Objects.requireNonNull(schema, "schema");
      Objects.requireNonNull(schema.integration(), "schema.integration");
      return new IntegrationKey(schema.integration().id(), schema.schemaVersion());
    }
  }
}
