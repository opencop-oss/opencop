// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

import com.opencop.core.sdk.model.objectgroup.ObjectGroup;

/**
 * The Object Groups of one connection, to create, rename and delete as well. Every change is made
 * while the connection is live and bound to the caller's integration.
 */
public interface WritableConnectionObjectGroups extends ConnectionObjectGroups {

  /**
   * Creates a group only this integration may rename or delete. Creating a locked group that
   * already exists succeeds without changing it, its name included; one that is {@code RETIRED} is
   * reactivated: the same group, its id included, returned {@code ACTIVE}, and listed so once the
   * connection's messages received before the call are processed. A reactivated group has no
   * members: its retirement ended them, and joins reported while it was retired were not recorded,
   * so report its members again.
   *
   * @throws ConnectionExtensionException with {@link ExtensionFailure#CONFLICT} and the code
   *     {@value #EXISTS} when the group exists unlocked, or {@value #LIMIT_EXCEEDED}; with {@link
   *     ExtensionFailure#BAD_REQUEST} and the code {@value #INVALID}
   * @throws RuntimeException when the host could not confirm it queued the group's reactivation,
   *     which every create does so no earlier report of the group gone upstream retires it; the
   *     group is left as it was, so repeat it
   */
  ObjectGroup createLockedGroup(String key, String name) throws ConnectionExtensionException;

  /**
   * Creates a group users may rename or delete too. Creating an unlocked group that already exists
   * succeeds without changing it, its name included; one that is {@code RETIRED} is reactivated:
   * the same group, its id included, returned {@code ACTIVE}, and listed so once the connection's
   * messages received before the call are processed. A reactivated group has no members: its
   * retirement ended them, and joins reported while it was retired were not recorded, so report its
   * members again.
   *
   * @throws ConnectionExtensionException with {@link ExtensionFailure#CONFLICT} and the code
   *     {@value #EXISTS} when the group exists locked, or {@value #LIMIT_EXCEEDED}; with {@link
   *     ExtensionFailure#BAD_REQUEST} and the code {@value #INVALID}
   * @throws RuntimeException when the host could not confirm it queued the group's reactivation,
   *     which every create does so no earlier report of the group gone upstream retires it; the
   *     group is left as it was, so repeat it
   */
  ObjectGroup createUnlockedGroup(String key, String name) throws ConnectionExtensionException;

  /**
   * Gives a group a new name. Giving it the name it has changes nothing.
   *
   * @throws ConnectionExtensionException with {@link ExtensionFailure#NOT_FOUND} and the code
   *     {@value #NOT_FOUND}; with {@link ExtensionFailure#BAD_REQUEST} and the code {@value
   *     #INVALID}
   * @throws RuntimeException when the host could not confirm the new name was passed on to the
   *     source's viewers; the rename is undone and the group keeps its name, so repeat it
   */
  ObjectGroup renameGroup(String key, String name) throws ConnectionExtensionException;

  /**
   * Deletes a group: it leaves the connection's groups at once, and its memberships end shortly
   * after. Its objects are left as they are, each keeping its own stale time. Deleting a missing
   * group does nothing more than repeat that, so a delete that failed part way can be repeated. A
   * group deleted this way can be created again, retired or not.
   *
   * @throws ConnectionExtensionException with {@link ExtensionFailure#BAD_REQUEST} and the code
   *     {@value #INVALID}
   * @throws RuntimeException when the host could not confirm its memberships were told to end; the
   *     delete is undone and the group kept, though its memberships may have ended, so repeat it
   */
  void deleteGroup(String key) throws ConnectionExtensionException;
}
