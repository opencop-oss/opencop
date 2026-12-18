// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.mapping.ingress;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupText;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Objects;
import java.util.Set;

/**
 * A change an ingress mapper reports to an object's Object Group memberships.
 *
 * <p>Mappers only report changes; the host records them, in the order the mapper reported them, as
 * memberships of the source the message came from. Objects do not carry their groups. An object can
 * join a group before it has been seen, and before its integration has created the group. Changes
 * reported for a BYOD source or a layer import are not recorded: those carry no Object Groups.
 *
 * <p>A join is not recorded while its group is gone upstream: from a retirement of a group the host
 * holds until the integration creates the group again, or deletes it. The retirement ended the
 * group's memberships, so report its members again once it is created again.
 *
 * <p>A change takes an object off the map only when a member list asks it to, through {@link
 * Orphans#HIDE}. A mapper that wants an object gone once a leave puts it in no group asks for that
 * beside the leave, with {@link DecodedMappingResult#withHideIfOrphaned}. A retirement never does:
 * a group gone upstream is not its objects gone.
 */
public sealed interface GroupChange {

  /** The longest object id or group key the host records. */
  int MAX_IDENTIFIER_LENGTH = ObjectGroupText.MAX_LENGTH;

  /**
   * The object becomes a member of the group. Joining a group it is already in changes nothing, and
   * a join to a group retired upstream is not recorded until its integration creates it again.
   */
  static GroupChange join(String objectId, String groupKey) {
    return new Join(objectId, groupKey);
  }

  /** The object stops being a member of the group. Leaving a group it is not in changes nothing. */
  static GroupChange leave(String objectId, String groupKey) {
    return new Leave(objectId, groupKey);
  }

  /**
   * The group's members are now exactly these objects: they join it, and every other member leaves
   * it. For a mapper that can say what a group holds but not what left it. Like a join, it is not
   * recorded while the group is retired upstream. The objects it makes leave stay on the map.
   */
  static GroupChange members(String groupKey, Set<String> objectIds) {
    return members(groupKey, objectIds, Orphans.KEEP);
  }

  /**
   * The same member list, saying what becomes of the objects it makes leave once its batch leaves
   * them in no group of the source: for a mapper whose upstream deletes what it removes from its
   * last container, so an object removed while the source was away goes as one removed live does.
   */
  static GroupChange members(String groupKey, Set<String> objectIds, Orphans orphans) {
    return new Members(groupKey, objectIds, orphans);
  }

  /**
   * The group is gone upstream: every membership in it ends, and its objects are left as they are.
   * When the host holds the group, joins to it are then not recorded until its integration creates
   * it again.
   */
  static GroupChange retire(String groupKey) {
    return new Retire(groupKey);
  }

  record Join(String objectId, String groupKey) implements GroupChange {
    public Join {
      requireText(objectId, "objectId");
      requireText(groupKey, "groupKey");
    }
  }

  record Leave(String objectId, String groupKey) implements GroupChange {
    public Leave {
      requireText(objectId, "objectId");
      requireText(groupKey, "groupKey");
    }
  }

  record Members(String groupKey, Set<String> objectIds, Orphans orphans) implements GroupChange {
    public Members {
      requireText(groupKey, "groupKey");
      Objects.requireNonNull(objectIds, "objectIds");
      objectIds.forEach(objectId -> requireText(objectId, "objectId"));
      objectIds = Collections.unmodifiableSet(new LinkedHashSet<>(objectIds));
      Objects.requireNonNull(orphans, "orphans");
    }
  }

  record Retire(String groupKey) implements GroupChange {
    public Retire {
      requireText(groupKey, "groupKey");
    }
  }

  /**
   * What becomes of the objects a member list makes leave that its batch leaves orphaned: in no
   * Object Group of the source, a membership recorded before its group exists counting as one.
   */
  enum Orphans {

    /** They stay on the map until their own stale time, as after any other Group Change. */
    KEEP,

    /**
     * The host takes them off the live map once it has recorded the list's batch, as it does the
     * objects a mapper asks to hide with {@link DecodedMappingResult#withHideIfOrphaned}, and
     * leaves the same ones: those an import of the source produced, those a later record of the
     * batch maps again, and those with no revision to take off. Only the objects this list makes
     * leave are concerned: one whose membership an earlier Group Change of the batch ended, such as
     * a leave, a retirement or a list keeping its orphans, keeps what that change left it.
     */
    HIDE
  }

  /**
   * Checked when the mapper reports the change, so an identifier the host cannot store fails that
   * one message rather than the whole batch that records it. The host's Object Group port refuses
   * the same keys.
   */
  private static void requireText(String value, String name) {
    Objects.requireNonNull(value, name);
    ObjectGroupText.requireKey(value, name);
  }
}
