// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.byod;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.ports.gateway.byod.ByodReconciliationObservation;
import com.opencop.core.api.general.ports.gateway.kafka.ByodSourceStatePublisher;
import com.opencop.core.api.general.ports.gateway.kafka.KafkaProvisioningService;
import com.opencop.core.api.general.ports.gateway.repository.DataSourceRepository;
import com.opencop.core.api.general.technical.observability.byod.MicrometerByodReconciliationObservation;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.security.NoSecurity;
import com.opencop.core.sdk.model.connection.spec.transport.TcpConfig;
import com.opencop.core.sdk.model.datasource.AccessMode;
import com.opencop.core.sdk.model.datasource.ByodSourceState;
import com.opencop.core.sdk.model.datasource.KafkaDataSource;
import com.opencop.core.sdk.model.datasource.SocketDataSource;
import com.opencop.core.sdk.technical.gateway.broker.kafka.MessageBrokerProvider;
import com.opencop.core.sdk.technical.gateway.broker.kafka.properties.LocalProviderProperties;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

class ByodReconciliationUsecaseTest {

  private static final String PROVIDER = MessageBrokerProvider.LOCAL.name();

  private DataSourceRepository repository;
  private ByodReconciliationObservation observation;
  private ByodSourceStatePublisher publisher;
  private KafkaProvisioningService provisioner;
  private ByodReconciliationUsecase service;

  @BeforeEach
  void setUp() {
    repository = mock(DataSourceRepository.class);
    observation = mock(ByodReconciliationObservation.class);
    publisher = mock(ByodSourceStatePublisher.class);
    provisioner = mock(KafkaProvisioningService.class);
    var providerConfig = new LocalProviderProperties("", "", 1048576, 10);
    service =
        new ByodReconciliationUsecase(
            repository, observation, publisher, provisioner, providerConfig);
  }

  @Test
  void enabledSources_publishStartedThenObserve() {
    var kafka = kafkaSource(true);
    when(repository.findAll(PROVIDER)).thenReturn(List.of(kafka));

    service.reconcile();

    var order = inOrder(publisher, observation);
    order
        .verify(publisher)
        .publish(argThat(state -> matches(kafka, state, ByodSourceState.Status.STARTED)));
    order.verify(observation).observe(kafka);
    verifyNoInteractions(provisioner);
  }

  @Test
  void disabledSources_removeAclPublishStoppedThenObserve() {
    var kafka = kafkaSource(false);
    when(repository.findAll(PROVIDER)).thenReturn(List.of(kafka));

    service.reconcile();

    InOrder order = inOrder(provisioner, publisher, observation);
    order.verify(provisioner).removeWriteAcl(kafka.username(), kafka.topicName());
    order
        .verify(publisher)
        .publish(argThat(state -> matches(kafka, state, ByodSourceState.Status.STOPPED)));
    order.verify(observation).observe(kafka);
  }

  @Test
  void mixedSources_reconcilesEnabledBeforeDisabled() {
    var enabled = kafkaSource(true);
    var disabled = kafkaSource(false);
    when(repository.findAll(PROVIDER)).thenReturn(List.of(disabled, enabled));

    service.reconcile();

    InOrder order = inOrder(publisher, observation, provisioner);
    order
        .verify(publisher)
        .publish(argThat(state -> matches(enabled, state, ByodSourceState.Status.STARTED)));
    order.verify(observation).observe(enabled);
    order.verify(provisioner).removeWriteAcl(disabled.username(), disabled.topicName());
    order
        .verify(publisher)
        .publish(argThat(state -> matches(disabled, state, ByodSourceState.Status.STOPPED)));
    order.verify(observation).observe(disabled);
  }

  @Test
  void enabledPublicationFailure_withObservationFailuresPreservesOriginalException() {
    var failing = kafkaSource(true);
    var later = kafkaSource(true);
    var publicationFailure = new IllegalStateException("kafka unavailable");
    when(repository.findAll(PROVIDER)).thenReturn(List.of(failing, later));
    when(repository.findById(failing.id()))
        .thenThrow(new IllegalStateException("database unavailable"));
    var failingRegistry = mock(MeterRegistry.class);
    doThrow(new IllegalStateException("registry unavailable"))
        .when(failingRegistry)
        .counter(
            MicrometerByodReconciliationObservation.STATE_CHECKS_TOTAL, "result", "check_failed");
    var productionObservation =
        new MicrometerByodReconciliationObservation(repository, failingRegistry);
    var providerConfig = new LocalProviderProperties("", "", 1_048_576, 10);
    service =
        new ByodReconciliationUsecase(
            repository, productionObservation, publisher, provisioner, providerConfig);
    doThrow(publicationFailure)
        .when(publisher)
        .publish(argThat(state -> state.sourceId().equals(failing.id())));

    var thrown = assertThrows(IllegalStateException.class, service::reconcile);

    assertSame(publicationFailure, thrown);
    InOrder order = inOrder(publisher, repository, failingRegistry);
    order
        .verify(publisher)
        .publish(argThat(state -> matches(failing, state, ByodSourceState.Status.STARTED)));
    order.verify(repository).findById(failing.id());
    order
        .verify(failingRegistry)
        .counter(
            MicrometerByodReconciliationObservation.STATE_CHECKS_TOTAL, "result", "check_failed");
    verify(publisher)
        .publish(argThat(state -> matches(failing, state, ByodSourceState.Status.STARTED)));
    verify(publisher, never()).publish(argThat(state -> state.sourceId().equals(later.id())));
    verify(repository, never()).findById(later.id());
    verifyNoInteractions(provisioner);
  }

  @Test
  void disabledAclFailure_preservesExceptionAndObservesAttempt() {
    var failing = kafkaSource(false);
    var later = kafkaSource(false);
    var failure = new IllegalStateException("acl unavailable");
    when(repository.findAll(PROVIDER)).thenReturn(List.of(failing, later));
    doThrow(failure).when(provisioner).removeWriteAcl(failing.username(), failing.topicName());

    var thrown = assertThrows(IllegalStateException.class, service::reconcile);

    assertSame(failure, thrown);
    verify(provisioner).removeWriteAcl(failing.username(), failing.topicName());
    verify(provisioner, never()).removeWriteAcl(later.username(), later.topicName());
    verify(publisher, never()).publish(any(ByodSourceState.class));
    verify(observation).observe(failing);
    verify(observation, never()).observe(later);
  }

  @Test
  void socketSources_areIgnored() {
    var socket =
        new SocketDataSource(
            UUID.randomUUID(),
            "tak-server",
            "default",
            new ConnectionSpec(
                new TcpConfig("127.0.0.1", 8087, null, null, null, null, new NoSecurity())),
            null,
            null,
            null,
            AccessMode.READ,
            true,
            null,
            null,
            null,
            Instant.now(),
            null,
            Instant.now(),
            null,
            null,
            true);
    when(repository.findAll(PROVIDER)).thenReturn(List.of(socket));

    service.reconcile();

    verifyNoInteractions(publisher);
    verifyNoInteractions(provisioner);
    verifyNoInteractions(observation);
  }

  @Test
  void noSources_isNoOp() {
    when(repository.findAll(PROVIDER)).thenReturn(List.of());

    service.reconcile();

    verify(publisher, never()).publish(any(ByodSourceState.class));
    verifyNoInteractions(provisioner);
    verifyNoInteractions(observation);
  }

  private static boolean matches(
      KafkaDataSource source, ByodSourceState state, ByodSourceState.Status expectedStatus) {
    return state.sourceId().equals(source.id())
        && state.topicName().equals(source.topicName())
        && state.username().equals(source.username())
        && state.status() == expectedStatus
        && state.updatedAt().equals(source.updatedAt())
        && state.version() == ByodSourceState.CURRENT_VERSION;
  }

  private static KafkaDataSource kafkaSource(boolean enabled) {
    var id = UUID.randomUUID();
    return new KafkaDataSource(
        id,
        "byod-" + id.toString().substring(0, 8),
        "default",
        "opencop.byod.test." + id,
        "byod-user-" + id,
        null,
        null,
        AccessMode.READ,
        enabled,
        null,
        null,
        Instant.now(),
        null,
        Instant.now(),
        null,
        null,
        PROVIDER,
        true);
  }
}
