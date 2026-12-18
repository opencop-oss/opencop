// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.policy.objectgroup;

import com.opencop.core.api.general.business.model.objectgroup.ObjectGroupCreation;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupText;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import com.opencop.core.sdk.ports.integration.connection.extension.ExtensionFailure;
import java.util.Optional;

/** What an integration may create and rename among its connection's Object Groups. */
public final class ObjectGroupPolicy {

  private ObjectGroupPolicy() {}

  /**
   * A key as the host stores it, by the rule mappers' Group Changes follow too.
   *
   * @throws ConnectionExtensionException when the key is blank, longer than the host stores, or
   *     holds a character it cannot store
   */
  public static String requireKey(String key) throws ConnectionExtensionException {
    if (ObjectGroupText.keyViolation(key).isPresent()) {
      throw invalid();
    }
    return key;
  }

  /**
   * A name as the host stores it: by the rule for keys, and with no control character.
   *
   * @throws ConnectionExtensionException when the name is blank, longer than the host stores, or
   *     holds a character it cannot store or a control character
   */
  public static String requireName(String name) throws ConnectionExtensionException {
    if (ObjectGroupText.nameViolation(name).isPresent()) {
      throw invalid();
    }
    return name;
  }

  /**
   * What a create of a group does. A group already there, locked or unlocked as asked, is a safe
   * repeat, or comes back if it was retired: joins count again from there, while the memberships
   * its retirement ended stay ended. A group there in another form is refused, since a create never
   * changes a group's lock.
   *
   * @throws ConnectionExtensionException when the group exists with the other lock
   */
  public static ObjectGroupCreation creation(Optional<ObjectGroup> existing, boolean locked)
      throws ConnectionExtensionException {
    if (existing.isEmpty()) {
      return ObjectGroupCreation.CREATE;
    }
    var group = existing.get();
    if (group.locked() != locked) {
      throw failure(ExtensionFailure.CONFLICT, ConnectionExceptionCodes.OBJECT_GROUP_EXISTS);
    }
    return group.state() == ObjectGroupState.RETIRED
        ? ObjectGroupCreation.REACTIVATE
        : ObjectGroupCreation.REPEAT;
  }

  /**
   * Keeps a connection's Object Groups within the deployment's limit.
   *
   * @param stored how many groups the connection already has
   * @throws ConnectionExtensionException when one more group would exceed the limit
   */
  public static void assertRoomForAnother(long stored, int maxGroups)
      throws ConnectionExtensionException {
    if (stored >= maxGroups) {
      throw failure(ExtensionFailure.CONFLICT, ConnectionExceptionCodes.OBJECT_GROUP_LIMIT);
    }
  }

  private static ConnectionExtensionException invalid() {
    return failure(ExtensionFailure.BAD_REQUEST, ConnectionExceptionCodes.OBJECT_GROUP_INVALID);
  }

  private static ConnectionExtensionException failure(
      ExtensionFailure family, ConnectionExceptionCodes code) {
    return new ConnectionExtensionException(family, code.code(), code.description());
  }
}
