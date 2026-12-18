// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

import com.opencop.core.api.general.business.model.connection.facility.ConnectionFacility;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ConnectionFacilitiesTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000001");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000011");

  private final List<String> steps = new ArrayList<>();

  /** Registered in any order, the facilities run in theirs. */
  @Test
  void eachStepRunsEveryFacilityInFacilityOrder() {
    var facilities = new ConnectionFacilities(everyFacility(Set.of(), Set.of()).reversed());

    facilities.inArchiveTransaction(SOURCE_ID);

    assertThat(steps)
        .containsExactlyElementsOf(
            Arrays.stream(ConnectionFacility.values())
                .map(facility -> "archive:" + facility)
                .toList());
  }

  @Test
  void theFirstFacilityRefusingAMoveInFacilityOrderNamesTheRefusal() {
    var facilities =
        new ConnectionFacilities(
            everyFacility(
                Set.of(ConnectionFacility.OBJECT_GROUPS, ConnectionFacility.RECORDS), Set.of()));

    assertThatIllegalStateException()
        .isThrownBy(() -> facilities.assertIntegrationChangeAllowed(SOURCE_ID))
        .withMessage("RECORDS refuses the move");
  }

  /** The change already committed: one facility's remains do not keep the others'. */
  @Test
  void aStepAfterACommitThatFailsLeavesTheNextOnesToRun() {
    var facilities =
        new ConnectionFacilities(
            everyFacility(Set.of(), Set.of(ConnectionFacility.SECRET_ENTRIES)));

    facilities.afterIntegrationLeft(SOURCE_ID, INTEGRATION_ID);

    assertThat(steps)
        .containsExactlyElementsOf(
            Arrays.stream(ConnectionFacility.values())
                .map(facility -> "left:" + facility)
                .toList());
  }

  /** In a transaction, a failing step fails it, so the change is undone. */
  @Test
  void aStepInATransactionThatFailsFailsIt() {
    var facilities =
        new ConnectionFacilities(everyFacility(Set.of(), Set.of(ConnectionFacility.MEMBERSHIPS)));

    assertThatIllegalStateException()
        .isThrownBy(() -> facilities.onIntegrationLeft(SOURCE_ID, INTEGRATION_ID));
  }

  @Test
  void everyFacilityHasExactlyOneLifecycle() {
    var every = everyFacility(Set.of(), Set.of());

    assertThatIllegalArgumentException()
        .isThrownBy(() -> new ConnectionFacilities(every.subList(1, every.size())))
        .withMessageContaining("RECORDS");
    var twice = new ArrayList<>(every);
    twice.add(every.getFirst());
    assertThatIllegalArgumentException()
        .isThrownBy(() -> new ConnectionFacilities(twice))
        .withMessageContaining("RECORDS");
  }

  /**
   * A lifecycle per facility that notes each step it runs, refuses a move when told to, and fails a
   * step when told to, after noting it.
   */
  private List<ConnectionFacilityLifecycle> everyFacility(
      Set<ConnectionFacility> blocking, Set<ConnectionFacility> failing) {
    return Arrays.stream(ConnectionFacility.values())
        .map(facility -> (ConnectionFacilityLifecycle) new Noting(facility, blocking, failing))
        .toList();
  }

  private final class Noting implements ConnectionFacilityLifecycle {

    private final ConnectionFacility facility;
    private final Set<ConnectionFacility> blocking;
    private final Set<ConnectionFacility> failing;

    private Noting(
        ConnectionFacility facility,
        Set<ConnectionFacility> blocking,
        Set<ConnectionFacility> failing) {
      this.facility = facility;
      this.blocking = blocking;
      this.failing = failing;
    }

    @Override
    public ConnectionFacility facility() {
      return facility;
    }

    @Override
    public void inArchiveTransaction(UUID sourceId) {
      note("archive");
    }

    @Override
    public void assertIntegrationChangeAllowed(UUID sourceId) {
      if (blocking.contains(facility)) {
        throw new IllegalStateException(facility + " refuses the move");
      }
    }

    @Override
    public void onIntegrationLeft(UUID sourceId, UUID integrationId) {
      note("leaving");
    }

    @Override
    public void afterIntegrationLeft(UUID sourceId, UUID integrationId) {
      note("left");
    }

    private void note(String step) {
      steps.add(step + ":" + facility);
      if (failing.contains(facility)) {
        throw new IllegalStateException(facility + " failed to " + step);
      }
    }
  }
}
