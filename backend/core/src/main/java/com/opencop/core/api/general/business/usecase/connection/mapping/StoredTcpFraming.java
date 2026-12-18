// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.mapping;

import com.opencop.core.api.general.ports.gateway.repository.DataSourceRepository;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.transport.TcpConfig;
import com.opencop.core.sdk.model.connection.spec.transport.TcpFraming;
import com.opencop.core.sdk.model.datasource.SocketDataSource;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** Reads the framing a stored connection splits its stream with, which only TCP stores. */
@Component
public class StoredTcpFraming {

  private final DataSourceRepository dataSources;

  public StoredTcpFraming(DataSourceRepository dataSources) {
    this.dataSources = dataSources;
  }

  /** The connection's stored framing; empty for one that stores none. */
  public Optional<TcpFraming> find(UUID sourceId) {
    return dataSources
        .findById(sourceId)
        .filter(SocketDataSource.class::isInstance)
        .map(SocketDataSource.class::cast)
        .map(SocketDataSource::spec)
        .map(ConnectionSpec::transport)
        .filter(TcpConfig.class::isInstance)
        .map(TcpConfig.class::cast)
        .map(TcpConfig::framing);
  }
}
