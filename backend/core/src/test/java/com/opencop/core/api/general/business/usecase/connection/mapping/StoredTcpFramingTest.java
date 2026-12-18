// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.mapping;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.ports.gateway.repository.DataSourceRepository;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.security.NoSecurity;
import com.opencop.core.sdk.model.connection.spec.transport.IntegrationTcpFraming;
import com.opencop.core.sdk.model.connection.spec.transport.TcpConfig;
import com.opencop.core.sdk.model.connection.spec.transport.TcpFraming;
import com.opencop.core.sdk.model.connection.spec.transport.TransportConfig;
import com.opencop.core.sdk.model.connection.spec.transport.UdpConfig;
import com.opencop.core.sdk.model.datasource.DataSource;
import com.opencop.core.sdk.model.datasource.KafkaDataSource;
import com.opencop.core.sdk.model.datasource.SocketDataSource;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class StoredTcpFramingTest {

  private static final UUID SOURCE_ID = UUID.fromString("5d0c2a1e-8b7f-4e36-9a14-2c3d4e5f6a7b");
  private static final TcpFraming FRAMING =
      new IntegrationTcpFraming(UUID.fromString("0b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9"));

  private DataSourceRepository dataSources;
  private StoredTcpFraming storedFraming;

  @BeforeEach
  void setUp() {
    dataSources = mock(DataSourceRepository.class);
    storedFraming = new StoredTcpFraming(dataSources);
  }

  @Test
  void aTcpConnectionGivesTheFramingItStores() {
    stored(socket(new ConnectionSpec(tcp(FRAMING))));

    assertThat(storedFraming.find(SOURCE_ID)).contains(FRAMING);
  }

  @Test
  void aTcpConnectionStoringNoFramingHasNone() {
    stored(socket(new ConnectionSpec(tcp(null))));

    assertThat(storedFraming.find(SOURCE_ID)).isEmpty();
  }

  @Test
  void aConnectionOverAnotherTransportHasNone() {
    stored(socket(new ConnectionSpec(new UdpConfig("127.0.0.1", 4242, null))));

    assertThat(storedFraming.find(SOURCE_ID)).isEmpty();
  }

  @Test
  void aSourceThatIsNotASocketConnectionOrIsMissingHasNone() {
    stored(mock(KafkaDataSource.class));
    assertThat(storedFraming.find(SOURCE_ID)).isEmpty();

    when(dataSources.findById(SOURCE_ID)).thenReturn(Optional.empty());
    assertThat(storedFraming.find(SOURCE_ID)).isEmpty();
  }

  private void stored(DataSource dataSource) {
    when(dataSources.findById(SOURCE_ID)).thenReturn(Optional.of(dataSource));
  }

  private static SocketDataSource socket(ConnectionSpec spec) {
    var socket = mock(SocketDataSource.class);
    when(socket.spec()).thenReturn(spec);
    return socket;
  }

  private static TransportConfig tcp(TcpFraming framing) {
    return new TcpConfig("127.0.0.1", 8087, null, null, null, framing, new NoSecurity());
  }
}
