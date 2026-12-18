// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.task;

import com.opencop.api.connect.business.model.task.ClaimedConnectionTask;
import com.opencop.api.connect.technical.gateway.resource.ConnectionResources;
import com.opencop.api.connect.technical.gateway.resource.Lease;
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
import java.util.UUID;

/**
 * What one attempt at a connection task is lent: its connection's resources, under one lease for
 * the attempt. Once its {@link #lease() lease} is revoked, every facility it lent refuses, so a
 * handler that ignored its interruption cannot go on acting.
 */
final class LentTaskContext<S> implements ConnectionTaskContext<S> {

  private final ClaimedConnectionTask task;
  private final S settings;
  private final ConnectionTaskLanes.Binding binding;
  private final Lease lease;

  LentTaskContext(ClaimedConnectionTask task, S settings, ConnectionTaskLanes.Binding binding) {
    this.task = task;
    this.settings = settings;
    this.binding = binding;
    this.lease =
        new Lease(
            "Attempt "
                + task.attempt()
                + " at connection task "
                + task.id()
                + " for connection "
                + task.sourceId());
  }

  /** The attempt's lease: revoked once the attempt ends, which stops it. */
  Lease lease() {
    return lease;
  }

  @Override
  public UUID sourceId() {
    return task.sourceId();
  }

  @Override
  public IntegrationConnectionSchemaReference integration() {
    return resources().integration();
  }

  @Override
  public S settings() {
    return settings;
  }

  @Override
  public ConnectionSpec setup() {
    return resources().setup();
  }

  @Override
  public SecretReader setupSecrets() {
    return resources().setupSecrets(lease);
  }

  @Override
  public WritableConnectionRecords records(String extensionId) {
    return resources().records(extensionId, lease);
  }

  @Override
  public WritableConnectionFiles files() {
    return resources().files(lease);
  }

  @Override
  public GroupChangeReports groupChanges() {
    return resources().groupChanges(lease);
  }

  @Override
  public ImportGroupChanges importGroupChanges() {
    return resources().importGroupChanges(lease);
  }

  @Override
  public ConnectionIngress ingress() {
    return resources().ingress(lease);
  }

  @Override
  public ConnectionImports imports() {
    return resources().imports(lease);
  }

  @Override
  public ConnectionMedia media() {
    return resources().media(lease);
  }

  @Override
  public ConnectionChannel channel() {
    return resources().channel(lease);
  }

  @Override
  public int attempt() {
    return task.attempt();
  }

  private ConnectionResources resources() {
    return binding.resources();
  }
}
