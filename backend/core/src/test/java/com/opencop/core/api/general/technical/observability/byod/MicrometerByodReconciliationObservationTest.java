// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.observability.byod;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.api.general.ports.gateway.repository.DataSourceRepository;
import com.opencop.core.sdk.model.datasource.AccessMode;
import com.opencop.core.sdk.model.datasource.KafkaDataSource;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Tag;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class MicrometerByodReconciliationObservationTest {

  private DataSourceRepository repository;
  private SimpleMeterRegistry registry;
  private Logger logger;
  private ListAppender<ILoggingEvent> appender;

  @BeforeEach
  void setUp() {
    repository = mock(DataSourceRepository.class);
    registry = new SimpleMeterRegistry();
    logger = (Logger) LoggerFactory.getLogger(MicrometerByodReconciliationObservation.class);
    appender = new ListAppender<>();
    appender.start();
    logger.addAppender(appender);
  }

  @AfterEach
  void tearDown() {
    logger.detachAppender(appender);
    appender.stop();
    registry.close();
  }

  @Test
  void observe_whenCurrentStateMatches_recordsUnchanged() {
    var snapshot = kafkaSource(true);
    when(repository.findById(snapshot.id())).thenReturn(Optional.of(kafkaSource(snapshot, true)));

    new MicrometerByodReconciliationObservation(repository, registry).observe(snapshot);

    assertCounter("unchanged", 1.0d);
    verify(repository).findById(snapshot.id());
  }

  @Test
  void observe_whenStateChangesAfterEffect_recordsChanged() {
    var snapshot = kafkaSource(true);
    when(repository.findById(snapshot.id())).thenReturn(Optional.of(kafkaSource(snapshot, false)));

    new MicrometerByodReconciliationObservation(repository, registry).observe(snapshot);

    assertCounter("changed", 1.0d);
    verify(repository).findById(snapshot.id());
  }

  @Test
  void observe_whenSourceIsMissing_recordsMissing() {
    var snapshot = kafkaSource(true);
    when(repository.findById(snapshot.id())).thenReturn(Optional.empty());

    new MicrometerByodReconciliationObservation(repository, registry).observe(snapshot);

    assertCounter("missing", 1.0d);
    verify(repository).findById(snapshot.id());
  }

  @Test
  void observe_whenReadFails_recordsCheckFailedAndWarnsWithoutDetails() {
    var snapshot = kafkaSource(true);
    when(repository.findById(snapshot.id()))
        .thenThrow(new IllegalStateException("jdbc url and source " + snapshot.id()));
    var observation = new MicrometerByodReconciliationObservation(repository, registry);

    assertDoesNotThrow(() -> observation.observe(snapshot));

    assertCounter("check_failed", 1.0d);
    verify(repository).findById(snapshot.id());
    assertSafeWarning(snapshot, "IllegalStateException");
  }

  @Test
  void observe_whenRegistryFails_preservesReconciliationAndWarnsOnce() {
    var snapshot = kafkaSource(true);
    when(repository.findById(snapshot.id())).thenReturn(Optional.of(snapshot));
    var failingRegistry = mock(MeterRegistry.class);
    doThrow(new IllegalStateException("registry failure with " + snapshot.id()))
        .when(failingRegistry)
        .counter(MicrometerByodReconciliationObservation.STATE_CHECKS_TOTAL, "result", "unchanged");
    var observation = new MicrometerByodReconciliationObservation(repository, failingRegistry);

    assertDoesNotThrow(() -> observation.observe(snapshot));

    verify(repository).findById(snapshot.id());
    verify(failingRegistry)
        .counter(MicrometerByodReconciliationObservation.STATE_CHECKS_TOTAL, "result", "unchanged");
    assertSafeWarning(snapshot, "IllegalStateException");
  }

  @Test
  void observe_whenMultipleReadsFail_emitsOnlyOneWarning() {
    var snapshot = kafkaSource(true);
    when(repository.findById(snapshot.id())).thenThrow(new IllegalArgumentException("db failure"));
    var observation = new MicrometerByodReconciliationObservation(repository, registry);

    observation.observe(snapshot);
    observation.observe(snapshot);

    assertCounter("check_failed", 2.0d);
    verify(repository, times(2)).findById(snapshot.id());
    assertSafeWarning(snapshot, "IllegalArgumentException");
  }

  private void assertCounter(String result, double expectedCount) {
    var counter =
        registry
            .find(MicrometerByodReconciliationObservation.STATE_CHECKS_TOTAL)
            .tag("result", result)
            .counter();

    assertNotNull(counter);
    assertEquals(expectedCount, counter.count());
    assertEquals(1, registry.getMeters().size());
    assertEquals(
        Set.of("result"),
        counter.getId().getTags().stream().map(Tag::getKey).collect(Collectors.toSet()));
    assertEquals(1, counter.getId().getTags().size());
  }

  private void assertSafeWarning(KafkaDataSource snapshot, String exceptionClass) {
    assertEquals(1, appender.list.size());
    var event = appender.list.getFirst();
    var message = event.getFormattedMessage();
    assertEquals("BYOD_OBSERVATION_FAILED exception_class=" + exceptionClass, message);
    assertFalse(message.contains(snapshot.id().toString()));
    assertNull(event.getThrowableProxy());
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
        "LOCAL",
        true);
  }

  private static KafkaDataSource kafkaSource(KafkaDataSource source, boolean enabled) {
    return new KafkaDataSource(
        source.id(),
        source.name(),
        source.tenant(),
        source.topicName(),
        source.username(),
        source.ingressMapperId(),
        source.integration(),
        source.access(),
        enabled,
        source.archivedAt(),
        source.archivedBy(),
        source.createdAt(),
        source.createdBy(),
        source.updatedAt(),
        source.updatedBy(),
        source.lastEventAt(),
        source.brokerProvider(),
        source.defaultVisible());
  }
}
