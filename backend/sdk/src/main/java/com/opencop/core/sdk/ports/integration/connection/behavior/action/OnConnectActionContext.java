// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.behavior.action;

import com.opencop.core.sdk.ports.integration.connection.ConnectionIngress;
import com.opencop.core.sdk.ports.integration.connection.ConnectionView;
import com.opencop.core.sdk.ports.integration.connection.GroupChangeReports;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.OnConnectAction;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ImportGroupChanges;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionRecords;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import com.opencop.core.sdk.ports.integration.connection.extension.ExtensionSecretEntry;
import com.opencop.core.sdk.ports.integration.connection.file.ConnectionFiles;

/**
 * What the host lends an on-connect action about the connection it runs for: its view, its
 * integration's records, files and extension secret entries to read, Group Changes by object or by
 * import, its own ingress, and task dispatch. The host confines everything here to this connection
 * and its integration: nothing here can name another.
 *
 * <p>How the action uses what it reads, such as reaching its upstream system, is the integration's
 * own business: it builds its own clients from the connection's setup and secrets, and sets their
 * timeouts within the host's action timeout. What the action works from is what the integration's
 * extensions keep on the connection, its records: a change to the records of an extension it
 * declares it reads runs the action again.
 *
 * <p>A context is lent for one attempt. Once the attempt ends, whether the action returned, threw,
 * outlived its timeout, was superseded by a newer run or its connection closed, every facility it
 * lent, and the reader of {@link #setupSecrets}, throws {@link IllegalStateException}: an action
 * that ignores its interruption cannot go on acting for the connection.
 *
 * @param <S> the effective settings type of the connection's schema
 */
public interface OnConnectActionContext<S> extends ConnectionView<S> {

  /**
   * The records an extension of this integration keeps on this connection, to read: those of an
   * extension the action declares in {@link OnConnectAction#recordsRead()} as they were when the
   * attempt started, any other's as they are when read.
   *
   * @param extensionId the extension's identifier, lowercase kebab-case
   * @throws IllegalArgumentException when the identifier is not lowercase kebab-case
   */
  ConnectionRecords records(String extensionId);

  /** The files the action's integration keeps on the connection, to read. */
  ConnectionFiles files();

  /**
   * The secret entry an extension of this integration keeps on this connection, to read.
   *
   * @param extensionId the extension's identifier, lowercase kebab-case
   * @throws IllegalArgumentException when the identifier is not lowercase kebab-case
   */
  ExtensionSecretEntry secretEntry(String extensionId);

  /** Reports changes to the connection's Object Group memberships. */
  GroupChangeReports groupChanges();

  /** Changes the connection's Object Group memberships by import. */
  ImportGroupChanges importGroupChanges();

  /** Publishes payloads for the connection's own ingress mapper. */
  ConnectionIngress ingress();

  /** Asks for work on this connection, run by a task handler of this integration. */
  ConnectionTasks tasks();
}
