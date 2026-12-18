// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.behavior.task;

import com.opencop.core.sdk.business.model.integration.StableKeySyntax;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import java.util.Arrays;
import java.util.Objects;
import java.util.function.Function;

/**
 * One kind of connection task an integration declares: its stable name, the record its payload is,
 * and how a payload names the work it asks for, so asking for the same work again while it is
 * pending or running adds nothing. The host stores a payload's fields with its own codec and hands
 * the integration's handler of the kind the record read back.
 *
 * <p>A payload record only ever gains fields: a stored payload is read ignoring the fields its
 * record no longer declares, and a field it lacks is read as null, so a payload record declares no
 * primitive fields.
 *
 * @param <P> the payload record
 */
public final class TaskKind<P extends Record> {

  private final String name;
  private final Class<P> payloadType;
  private final Function<? super P, String> dedupeKey;

  private TaskKind(String name, Class<P> payloadType, Function<? super P, String> dedupeKey) {
    if (!StableKeySyntax.isValid(name)) {
      throw new IllegalArgumentException(
          "Task kind must be " + StableKeySyntax.DESCRIPTION + ": " + name);
    }
    if (declaresPrimitive(Objects.requireNonNull(payloadType, "payloadType"))) {
      throw new IllegalArgumentException(
          "A payload of task kind " + name + " declares no primitive field: " + payloadType);
    }
    this.name = name;
    this.payloadType = payloadType;
    this.dedupeKey = Objects.requireNonNull(dedupeKey, "dedupeKey");
  }

  /**
   * @param name stored with each task and naming its handler: lowercase kebab-case, unique among
   *     the integration's task kinds
   * @param dedupeKey names the work a payload asks for, such as the file to fetch
   * @throws IllegalArgumentException when the name is not lowercase kebab-case, or the payload
   *     declares a primitive field
   */
  public static <P extends Record> TaskKind<P> of(
      String name, Class<P> payloadType, Function<? super P, String> dedupeKey) {
    return new TaskKind<>(name, payloadType, dedupeKey);
  }

  public String name() {
    return name;
  }

  public Class<P> payloadType() {
    return payloadType;
  }

  /**
   * The dedupe key of a payload of this kind, as the kind names its work.
   *
   * @throws IllegalArgumentException when the payload is of another record, or its key is blank or
   *     longer than {@value ConnectionTasks#MAX_DEDUPE_KEY_LENGTH} characters
   */
  public String dedupeKey(Record payload) {
    if (!payloadType.isInstance(payload)) {
      throw new IllegalArgumentException(
          "A payload of task kind " + name + " must be a " + payloadType.getSimpleName());
    }
    var key = dedupeKey.apply(payloadType.cast(payload));
    if (!isStorableKey(key)) {
      throw new IllegalArgumentException(
          "Task dedupe key must be non-blank and at most "
              + ConnectionTasks.MAX_DEDUPE_KEY_LENGTH
              + " characters");
    }
    return key;
  }

  /**
   * A field a stored payload lacks is read as null, which no primitive holds: a payload stored
   * before its record gained the field could not be read, and would be deleted.
   */
  private static boolean declaresPrimitive(Class<? extends Record> payloadType) {
    return Arrays.stream(payloadType.getRecordComponents())
        .anyMatch(component -> component.getType().isPrimitive());
  }

  /** The key is stored, and indexed, with each task. */
  private static boolean isStorableKey(String key) {
    return key != null && !key.isBlank() && key.length() <= ConnectionTasks.MAX_DEDUPE_KEY_LENGTH;
  }
}
