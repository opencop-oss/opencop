// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.dataimport;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupText;
import java.util.Objects;
import java.util.UUID;

/**
 * An instruction about one of a source's imports, by its id. The host publishes it on the raw topic
 * under the source's key, so the processor applies it in order with the source's own messages. The
 * source travels in the record's {@code opencop-source-id} header, as for every raw record.
 *
 * <p>The kind is a stable word rather than a Java name: a record already in a topic or a
 * dead-letter topic must still be read when a class moves.
 *
 * @param kind {@value #HIDE_KIND}, {@value #FORGET_KIND}, {@value #JOIN_KIND} or {@value
 *     #LEAVE_KIND}
 * @param groupKey the group the import's objects join or leave, for those kinds only
 * @param integrationId the integration that asked for the join or leave, which the processor
 *     records it for only while the connection is bound to it; for those kinds only
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ImportInstruction(String kind, UUID importId, String groupKey, UUID integrationId) {

  /** Take what the import produced off the live map, then forget it. */
  private static final String HIDE_KIND = "hide";

  /** Forget what the import produced, leaving it as it is. */
  private static final String FORGET_KIND = "forget";

  /** Every object the import produced joins a group. */
  private static final String JOIN_KIND = "join";

  /** Every object the import produced leaves a group. */
  private static final String LEAVE_KIND = "leave";

  /** What an instruction asks of the host. */
  public enum Effect {
    HIDE,
    FORGET,
    JOIN,
    LEAVE
  }

  public ImportInstruction {
    Objects.requireNonNull(kind, "kind");
    Objects.requireNonNull(importId, "importId");
  }

  public static ImportInstruction hide(UUID importId) {
    return new ImportInstruction(HIDE_KIND, importId, null, null);
  }

  public static ImportInstruction forget(UUID importId) {
    return new ImportInstruction(FORGET_KIND, importId, null, null);
  }

  /**
   * @throws IllegalArgumentException when the host cannot record the group key, as for a Group
   *     Change
   */
  public static ImportInstruction join(UUID importId, String groupKey, UUID integrationId) {
    return new ImportInstruction(
        JOIN_KIND, importId, checked(groupKey), integrationId(integrationId));
  }

  /**
   * @throws IllegalArgumentException when the host cannot record the group key, as for a Group
   *     Change
   */
  public static ImportInstruction leave(UUID importId, String groupKey, UUID integrationId) {
    return new ImportInstruction(
        LEAVE_KIND, importId, checked(groupKey), integrationId(integrationId));
  }

  /**
   * What it asks of the host.
   *
   * @throws IllegalArgumentException when its kind is one this host does not know
   */
  public Effect effect() {
    return switch (kind) {
      case HIDE_KIND -> Effect.HIDE;
      case FORGET_KIND -> Effect.FORGET;
      case JOIN_KIND -> Effect.JOIN;
      case LEAVE_KIND -> Effect.LEAVE;
      default -> throw new IllegalArgumentException("Unknown import instruction: " + kind);
    };
  }

  private static String checked(String groupKey) {
    ObjectGroupText.requireKey(groupKey, "groupKey");
    return groupKey;
  }

  private static UUID integrationId(UUID integrationId) {
    return Objects.requireNonNull(integrationId, "integrationId");
  }
}
