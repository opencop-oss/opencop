// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.gateway.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.websocket.business.model.objectgroup.ObjectGroupMembers;
import com.opencop.websocket.business.model.objectgroup.ObjectGroupSnapshot;
import com.opencop.websocket.ports.gateway.objectgroup.ObjectGroupSnapshotReader;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Reads a source's snapshot in one repeatable-read transaction, so its groups, their Memberships
 * and its revision are all as of the same moment. Deleted groups are kept only as records, and
 * Memberships of a key Core does not hold yet, or deleted, are left out.
 */
public class JpaObjectGroupSnapshotReader implements ObjectGroupSnapshotReader {

  private static final long REVISION_BEFORE_ANY_CHANGE = 0;

  // At most this many snapshot reads hold a connection at once, taking turns in arrival order. A
  // burst of subscribes, as every tab reconnects after a restart, then cannot take every connection
  // of the pool (10 by default) from the access checks and other reads every session shares.
  private static final int CONCURRENT_READS = 4;

  private final ObjectGroupSnapshotJpaRepository repository;
  private final TransactionTemplate snapshotTransactions;
  private final Semaphore reads = new Semaphore(CONCURRENT_READS, true);

  public JpaObjectGroupSnapshotReader(
      ObjectGroupSnapshotJpaRepository repository, PlatformTransactionManager transactionManager) {
    this.repository = repository;
    this.snapshotTransactions = new TransactionTemplate(transactionManager);
    snapshotTransactions.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    snapshotTransactions.setReadOnly(true);
  }

  @Override
  public ObjectGroupSnapshot read(UUID sourceId) {
    try {
      reads.acquire();
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(
          "Interrupted waiting to read the Object Group Snapshot of " + sourceId, e);
    }
    try {
      return snapshotTransactions.execute(
          _ -> new ObjectGroupSnapshot(revision(sourceId), groups(sourceId), members(sourceId)));
    } finally {
      reads.release();
    }
  }

  // Read first: under repeatable read, the transaction's first statement fixes the moment every
  // later read sees.
  private long revision(UUID sourceId) {
    return repository.findRevision(sourceId).orElse(REVISION_BEFORE_ANY_CHANGE);
  }

  private List<ObjectGroup> groups(UUID sourceId) {
    return repository.findLiveGroups(sourceId).stream()
        .map(group -> group.objectGroup().toObjectGroup(group.goneUpstream()))
        .toList();
  }

  private List<ObjectGroupMembers> members(UUID sourceId) {
    var objectIdsByKey = new LinkedHashMap<String, List<String>>();
    for (var membership : repository.findLiveMemberships(sourceId)) {
      objectIdsByKey
          .computeIfAbsent(membership.groupKey(), _ -> new ArrayList<>())
          .add(membership.objectId());
    }
    return objectIdsByKey.entrySet().stream()
        .map(members -> new ObjectGroupMembers(members.getKey(), members.getValue()))
        .toList();
  }
}
