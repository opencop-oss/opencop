// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.business.model.Caller;
import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.api.general.ports.gateway.objectgroup.GroupChangeReportPublisher;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.transport.UdpConfig;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.ports.integration.connection.GroupChangeReports;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

/** Group Changes a managing extension reports, sent only while its connection is live and bound. */
class ExtensionGroupChangeReportsTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000e01");
  private static final IntegrationConnectionSchemaReference INTEGRATION =
      new IntegrationConnectionSchemaReference(
          UUID.fromString("00000000-0000-4000-8000-000000000e11"), 1);
  private static final List<GroupChange> EMPTIED =
      List.of(GroupChange.members("alpha", Set.of(), GroupChange.Orphans.HIDE));
  private static final String HELD = "held";
  private static final String PUBLISHED = "published";
  private static final String RELEASED = "released";

  /** How an archived data source refuses a write, whatever the operation. */
  private static final String ARCHIVED_REFUSAL = "Archived data source is read-only";

  private final GroupChangeReportPublisher publisher = mock(GroupChangeReportPublisher.class);
  private final GuardedConnectionWrites writes = mock(GuardedConnectionWrites.class);
  private final List<String> events = new ArrayList<>();
  private Optional<HeldConnection> held =
      Optional.of(new HeldConnection(false, INTEGRATION.integrationId()));
  private GroupChangeReports reports;

  @BeforeEach
  void setUp() {
    when(writes.holding(eq(SOURCE_ID), any()))
        .thenAnswer(
            invocation -> {
              events.add(HELD);
              var published =
                  invocation.<Function<Optional<HeldConnection>, Object>>getArgument(1).apply(held);
              events.add(RELEASED);
              return published;
            });
    reports = new ExtensionGroupChangeReports(publisher, writes).lend(scope());
  }

  /**
   * An extension reports for its own connection only, as its integration's, so the processor
   * records the changes only while the connection is bound to that integration.
   */
  @Test
  void reportsForTheScopesConnectionAsItsIntegrationsWhileHoldingIt() {
    doAnswer(
            _ -> {
              events.add(PUBLISHED);
              return null;
            })
        .when(publisher)
        .publish(any(), any(), any());

    reports.report(EMPTIED);

    verify(publisher).publish(SOURCE_ID, INTEGRATION.integrationId(), EMPTIED);
    assertThat(events).containsExactly(HELD, PUBLISHED, RELEASED);
  }

  @Test
  void anArchivedConnectionIsRefusedAsAnArchivedDataSourceAndNothingIsSent() {
    held = Optional.of(new HeldConnection(true, INTEGRATION.integrationId()));

    assertRefusedAsArchived(() -> reports.report(EMPTIED));
    verifyNoInteractions(publisher);
  }

  @Test
  void aConnectionThatIsGoneIsRefusedAndNothingIsSent() {
    held = Optional.empty();

    assertRefusedAsArchived(() -> reports.report(EMPTIED));
    verifyNoInteractions(publisher);
  }

  /**
   * A connection moved to another integration since the invocation started no longer offers the
   * extension, and its groups are no longer the extension's to change.
   */
  @Test
  void aConnectionMovedToAnotherIntegrationIsRefusedAsTheIntegrationUnavailable() {
    held = Optional.of(new HeldConnection(false, UUID.randomUUID()));

    assertThatThrownBy(() -> reports.report(EMPTIED))
        .isInstanceOfSatisfying(
            GlobalOpenCopException.class,
            error ->
                assertThat(error.getCode())
                    .isEqualTo(ConnectionExceptionCodes.INTEGRATION_UNAVAILABLE.code()));
    verifyNoInteractions(publisher);
  }

  /** So a caller whose changes did not reach the broker knows to report them again. */
  @Test
  void changesTheBrokerDidNotAcknowledgeFailTheCaller() {
    var notQueued = new IllegalStateException("broker down");
    doAnswer(
            _ -> {
              throw notQueued;
            })
        .when(publisher)
        .publish(any(), any(), any());

    assertThatThrownBy(() -> reports.report(EMPTIED)).isSameAs(notQueued);
  }

  /**
   * Refused as Core refuses any change to an archived data source: a lifecycle conflict, not the
   * integration's unavailability, which a connection moved to another integration gets.
   */
  private static void assertRefusedAsArchived(ThrowingCallable report) {
    assertThatThrownBy(report)
        .isExactlyInstanceOf(GlobalOpenCopException.class)
        .hasMessageStartingWith(ARCHIVED_REFUSAL)
        .satisfies(
            error ->
                assertThat(((GlobalOpenCopException) error).getHttpStatus())
                    .isEqualTo(HttpStatus.CONFLICT));
  }

  private static ExtensionScope scope() {
    return new ExtensionScope(
        SOURCE_ID,
        INTEGRATION,
        new Object(),
        new ConnectionSpec(new UdpConfig("remote.example", 4242, null)),
        ref -> null,
        "stored",
        new Caller(UUID.randomUUID(), "Ada Lovelace", null, false));
  }
}
