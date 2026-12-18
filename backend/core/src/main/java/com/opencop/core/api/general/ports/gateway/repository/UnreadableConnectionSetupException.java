// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.gateway.repository;

import com.opencop.core.sdk.model.connection.add.TransportKind;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import org.springframework.http.HttpStatus;

/**
 * A single read met a connection whose stored setup cannot be read. Such a connection exists, so
 * answering that it does not would mislead; it takes no change but its deletion, which needs only
 * what the read could still tell: its name and transport.
 */
public class UnreadableConnectionSetupException extends GlobalOpenCopException {

  private static final String MESSAGE =
      "The connection's stored setup cannot be read; delete the connection and create it again";

  private final String name;
  private final TransportKind provider;

  public UnreadableConnectionSetupException(String name, TransportKind provider) {
    super(MESSAGE, HttpStatus.CONFLICT);
    this.name = name;
    this.provider = provider;
  }

  public String name() {
    return name;
  }

  public TransportKind provider() {
    return provider;
  }
}
