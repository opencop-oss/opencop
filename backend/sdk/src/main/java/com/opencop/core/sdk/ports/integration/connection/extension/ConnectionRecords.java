// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

import com.opencop.core.sdk.business.model.integration.connection.extension.ConnectionRecord;
import java.util.List;
import java.util.Optional;

/**
 * The records one extension keeps on one connection, by collection and key, to read. The host
 * confines them to that connection and that extension: nothing here can name another.
 *
 * <p>Records hold what users create through the extension, never secrets. The host caps each
 * document's size and the number of records the extension keeps on the connection.
 *
 * <p>Collection and key names are non-blank and at most {@value #MAX_NAME_LENGTH} characters; a
 * name breaking that is a bug in the caller, refused with {@link IllegalArgumentException}. A
 * refused write's {@link ConnectionExtensionException#code()} tells why it was refused: {@value
 * #REVISION_CONFLICT} or {@value #LIMIT_EXCEEDED}.
 *
 * @see WritableConnectionRecords
 */
public interface ConnectionRecords {

  /** The longest collection or key name the host stores. */
  int MAX_NAME_LENGTH = 200;

  /** The code of a write refused because the record is not at the expected revision. */
  String REVISION_CONFLICT = "CONNECTION_RECORD_REVISION_CONFLICT";

  /** The code of a write refused because it would exceed the host's caps. */
  String LIMIT_EXCEEDED = "CONNECTION_RECORD_LIMIT";

  /**
   * @throws IllegalArgumentException when a name is blank or longer than {@value #MAX_NAME_LENGTH}
   */
  Optional<ConnectionRecord> get(String collection, String key);

  /**
   * Every record of the collection, in key order.
   *
   * @throws IllegalArgumentException when the name is blank or longer than {@value
   *     #MAX_NAME_LENGTH}
   */
  List<ConnectionRecord> list(String collection);
}
