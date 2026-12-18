// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.behavior.task;

import com.opencop.core.sdk.ports.integration.connection.ConnectionChannel;
import com.opencop.core.sdk.ports.integration.connection.ConnectionIngress;
import com.opencop.core.sdk.ports.integration.connection.ConnectionRefusedException;
import com.opencop.core.sdk.ports.integration.connection.ConnectionView;
import com.opencop.core.sdk.ports.integration.connection.GroupChangeReports;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ConnectionImports;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ImportGroupChanges;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import com.opencop.core.sdk.ports.integration.connection.media.ConnectionMedia;

/**
 * What the host lends a task handler about the connection its task runs for: its view, its
 * integration's records and files to read and write, Group Changes by object or by import, its own
 * ingress, imports into its source, media of its source, and its socket. The host confines
 * everything here to this connection: nothing here can name another.
 *
 * <p>A context is lent for one attempt. Once the attempt ends, whether the handler returned, threw
 * or outlived its time limit, every facility it lent, and the reader of {@link #setupSecrets},
 * throws {@link IllegalStateException}: a handler that ignores its interruption cannot go on acting
 * for the connection.
 *
 * @param <S> the effective settings type of the connection's schema
 */
public interface ConnectionTaskContext<S> extends ConnectionView<S> {

  /**
   * The records an extension of this integration keeps on this connection, to read and write as the
   * extension's own operations do, within the same limits. A write is refused with {@link
   * ConnectionRefusedException} once the connection is deleted or uses another integration.
   *
   * @param extensionId the extension's identifier, lowercase kebab-case
   * @throws IllegalArgumentException when the identifier is not lowercase kebab-case
   */
  WritableConnectionRecords records(String extensionId);

  /**
   * The files the task's integration keeps on the connection, and only those: stored or deleted
   * only while the connection is live and bound to it.
   */
  WritableConnectionFiles files();

  /** Reports changes to the connection's Object Group memberships. */
  GroupChangeReports groupChanges();

  /** Publishes payloads for the connection's own ingress mapper. */
  ConnectionIngress ingress();

  /** Imports content into the connection's source, under an import id. */
  ConnectionImports imports();

  /** Changes the connection's Object Group memberships by import. */
  ImportGroupChanges importGroupChanges();

  /** Keeps files as media of the connection's source, and attaches them to its objects. */
  ConnectionMedia media();

  /** Writes on the connection's socket. */
  ConnectionChannel channel();

  /** Which attempt this is, from 1; the handler's last is its maximum attempt count. */
  int attempt();
}
