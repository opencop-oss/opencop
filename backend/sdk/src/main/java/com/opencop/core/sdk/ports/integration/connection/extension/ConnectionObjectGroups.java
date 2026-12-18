// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupText;
import java.util.List;

/**
 * The Object Groups of one connection, to read: named groups of its objects, shown and hidden
 * together on the map. What the connection follows upstream is the integration's own state, not its
 * groups. The host confines them to this connection: nothing here can name another.
 *
 * <p>Keys and names are non-blank, at most {@value #MAX_KEY_LENGTH} and {@value #MAX_NAME_LENGTH}
 * characters, and hold no NUL; a name holds no control character either. Neither is trimmed, and a
 * mapper's Group Changes take keys by the same rule. The host caps how many groups a connection
 * keeps. A refused call's {@link ConnectionExtensionException#code()} tells why it was refused:
 * {@value #INVALID}, {@value #EXISTS}, {@value #NOT_FOUND} or {@value #LIMIT_EXCEEDED}.
 *
 * @see WritableConnectionObjectGroups
 */
public interface ConnectionObjectGroups {

  /** The longest key the host stores. */
  int MAX_KEY_LENGTH = ObjectGroupText.MAX_LENGTH;

  /** The longest name the host stores. */
  int MAX_NAME_LENGTH = ObjectGroupText.MAX_LENGTH;

  /**
   * The code of a call refused because a key or name is blank, too long or holds a NUL, or a name
   * holds a control character.
   */
  String INVALID = "OBJECT_GROUP_INVALID";

  /** The code of a create refused because the group exists with the other lock. */
  String EXISTS = "OBJECT_GROUP_EXISTS";

  /** The code of a call refused because the connection has no group with the key. */
  String NOT_FOUND = "OBJECT_GROUP_NOT_FOUND";

  /** The code of a create refused because the connection keeps as many groups as it may. */
  String LIMIT_EXCEEDED = "OBJECT_GROUP_LIMIT";

  /** Every group of the connection, in key order. */
  List<ObjectGroup> listGroups();

  /**
   * How many groups the connection may keep, so an extension can refuse work it could not finish
   * before acting upstream: a create beyond it is refused with {@value #LIMIT_EXCEEDED}.
   */
  int limit();
}
