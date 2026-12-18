// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

import com.opencop.core.sdk.ports.integration.connection.ConnectionView;
import com.opencop.core.sdk.ports.integration.connection.file.ConnectionFiles;
import java.util.UUID;

/**
 * What the host lends an extension operation that only reads, and an extension's delete hook, about
 * the connection: its view, and the records of its integration's extensions, its integration's
 * files, the connection's Object Groups and the extension's secret entry, all to read. The host has
 * already checked that the caller may invoke the operation; the handler never sees who the caller
 * is beyond their id.
 *
 * <p>How the extension uses what it reads, such as reaching its remote system, is the extension's
 * own business: it builds its own clients and sets their timeouts.
 *
 * @param <S> the effective settings type of the connection's schema
 * @see ManagingExtensionContext
 */
public interface ConnectionExtensionContext<S> extends ConnectionView<S> {

  /** The records the extension keeps on the connection. */
  ConnectionRecords records();

  /**
   * The records an extension of the connection's integration keeps on the connection, to read: the
   * extension's own, or another's of the same integration.
   *
   * @param extensionId the extension's identifier, lowercase kebab-case
   * @throws IllegalArgumentException when the identifier is not lowercase kebab-case
   */
  ConnectionRecords records(String extensionId);

  /** The files the extension's integration keeps on the connection, and only those. */
  ConnectionFiles files();

  /** The connection's Object Groups, and only those. */
  ConnectionObjectGroups objectGroups();

  /** The extension's own secret entry on the connection. */
  ExtensionSecretEntry secretEntry();

  /** The internal id of the user invoking the operation, for the extension's own audit. */
  UUID actingUserId();
}
