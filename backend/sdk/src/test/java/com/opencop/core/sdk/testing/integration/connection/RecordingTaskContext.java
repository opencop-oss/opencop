// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.testing.integration.connection;

import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.ports.gateway.secrets.SecretReader;
import com.opencop.core.sdk.ports.integration.connection.ConnectionChannel;
import com.opencop.core.sdk.ports.integration.connection.ConnectionIngress;
import com.opencop.core.sdk.ports.integration.connection.GroupChangeReports;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskContext;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ConnectionImports;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ImportGroupChanges;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import com.opencop.core.sdk.ports.integration.connection.media.ConnectionMedia;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * A first attempt's task context for tests, recording what the handler writes on the connection's
 * socket. It lends the connection's id and its socket only: asking it for anything else fails the
 * test.
 *
 * @param <S> the effective settings type of the connection's schema
 */
public final class RecordingTaskContext<S> implements ConnectionTaskContext<S> {

  private static final int FIRST_ATTEMPT = 1;

  private final UUID sourceId;
  private final List<byte[]> sent = new ArrayList<>();

  private RecordingTaskContext(UUID sourceId) {
    this.sourceId = Objects.requireNonNull(sourceId, "sourceId");
  }

  public static <S> RecordingTaskContext<S> forConnection(UUID sourceId) {
    return new RecordingTaskContext<>(sourceId);
  }

  @Override
  public UUID sourceId() {
    return sourceId;
  }

  @Override
  public IntegrationConnectionSchemaReference integration() {
    throw unsupported("integration()");
  }

  @Override
  public S settings() {
    throw unsupported("settings()");
  }

  @Override
  public ConnectionSpec setup() {
    throw unsupported("setup()");
  }

  @Override
  public SecretReader setupSecrets() {
    throw unsupported("setupSecrets()");
  }

  @Override
  public WritableConnectionFiles files() {
    throw unsupported("files()");
  }

  @Override
  public WritableConnectionRecords records(String extensionId) {
    throw unsupported("records()");
  }

  @Override
  public GroupChangeReports groupChanges() {
    throw unsupported("groupChanges()");
  }

  @Override
  public ConnectionIngress ingress() {
    throw unsupported("ingress()");
  }

  @Override
  public ConnectionImports imports() {
    throw unsupported("imports()");
  }

  @Override
  public ImportGroupChanges importGroupChanges() {
    throw unsupported("importGroupChanges()");
  }

  @Override
  public ConnectionMedia media() {
    throw unsupported("media()");
  }

  @Override
  public ConnectionChannel channel() {
    return payload -> sent.add(Objects.requireNonNull(payload, "payload").clone());
  }

  @Override
  public int attempt() {
    return FIRST_ATTEMPT;
  }

  /** What the handler wrote on the connection's socket, in order. */
  public List<byte[]> sent() {
    return List.copyOf(sent);
  }

  private static UnsupportedOperationException unsupported(String method) {
    return new UnsupportedOperationException("This test context does not support " + method);
  }
}
