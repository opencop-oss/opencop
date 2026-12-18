// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.factory.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupDeleted;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupReactivated;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupRenamed;
import com.opencop.processor.business.model.objectgroup.ObjectGroupHostRecord;
import java.util.UUID;

/**
 * Reads the host's records of what it did to a source's Object Groups. A record that does not carry
 * what the host did is read as one that changed the group: it made a new one, or deleted one.
 */
public final class ObjectGroupHostRecordFactory {

  private ObjectGroupHostRecordFactory() {}

  /** The host's record of a delete of one of the source's groups. */
  public static ObjectGroupHostRecord deleted(UUID source, ObjectGroupDeleted deleted) {
    if (deleted.change() == null) {
      return new ObjectGroupHostRecord(
          source, deleted.groupKey(), ObjectGroupHostRecord.Kind.DELETED);
    }
    var kind =
        switch (deleted.change()) {
          case DELETED -> ObjectGroupHostRecord.Kind.DELETED;
          case ALREADY_DELETED -> ObjectGroupHostRecord.Kind.ALREADY_DELETED;
        };
    return new ObjectGroupHostRecord(source, deleted.groupKey(), kind);
  }

  /** The host's record of a rename of one of the source's groups. */
  public static ObjectGroupHostRecord renamed(UUID source, ObjectGroupRenamed renamed) {
    return new ObjectGroupHostRecord(
        source, renamed.groupKey(), ObjectGroupHostRecord.Kind.RENAMED);
  }

  /** The host's record of a create of one of the source's groups. */
  public static ObjectGroupHostRecord created(UUID source, ObjectGroupReactivated reactivated) {
    if (reactivated.change() == null) {
      return new ObjectGroupHostRecord(
          source, reactivated.groupKey(), ObjectGroupHostRecord.Kind.CREATED);
    }
    var kind =
        switch (reactivated.change()) {
          case CREATED -> ObjectGroupHostRecord.Kind.CREATED;
          case REACTIVATED -> ObjectGroupHostRecord.Kind.REACTIVATED;
          case REPEATED -> ObjectGroupHostRecord.Kind.REPEATED;
        };
    return new ObjectGroupHostRecord(source, reactivated.groupKey(), kind);
  }
}
