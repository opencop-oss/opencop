// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

import com.opencop.core.sdk.ports.integration.connection.GroupChangeReports;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ConnectionImportInstructions;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;

/**
 * What the host lends an extension operation that manages the connection: everything a reading
 * operation gets, its own to write as well, task dispatch, instructions about the connection's
 * imports, and reports of its Object Group memberships. It reads the records of its integration's
 * other extensions, and writes only its own. Only who administers the connection may invoke such an
 * operation. Every write is made while the connection is live and bound to the extension's
 * integration.
 *
 * @param <S> the effective settings type of the connection's schema
 */
public interface ManagingExtensionContext<S> extends ConnectionExtensionContext<S> {

  /** The records the extension keeps on the connection, to read and write. */
  @Override
  WritableConnectionRecords records();

  @Override
  WritableConnectionFiles files();

  @Override
  WritableConnectionObjectGroups objectGroups();

  @Override
  WritableExtensionSecretEntry secretEntry();

  /** Asks the Connect instance running the connection for work, on this connection only. */
  ConnectionTasks tasks();

  /** Instructs the host about the connection's imports, by their id. */
  ConnectionImportInstructions importInstructions();

  /**
   * Reports changes to the connection's Object Group memberships, as its integration's. They are
   * recorded before what the operation then does to the connection's groups, such as deleting one,
   * and after what the broker already holds of the connection; a payload the connection received
   * but had not yet published when the operation reported can be recorded after them. So an
   * operation can say what only it knows of a group's members, as a member list that hides what it
   * leaves orphaned ({@code Orphans.HIDE}), reported before the group is deleted, so its objects in
   * no other group leave the map.
   */
  GroupChangeReports groupChanges();
}
