// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.component.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.websocket.business.model.objectgroup.ObjectGroupMembers;
import com.opencop.websocket.component.support.AbstractWebSocketComponentIT;
import com.opencop.websocket.ports.gateway.objectgroup.ObjectGroupSnapshotReader;
import com.opencop.websocket.technical.gateway.objectgroup.ObjectGroupSnapshotJpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;

/**
 * A snapshot is read as of one moment: a change committed while it is being read is in neither its
 * revision nor its Memberships, and the next snapshot has both.
 */
@Import(ObjectGroupSnapshotReaderComponentIT.PausingRepositoryConfig.class)
class ObjectGroupSnapshotReaderComponentIT extends AbstractWebSocketComponentIT {

  private static final long WAIT_SECONDS = 10;
  private static final String KEY = "alpha";

  @Autowired private ObjectGroupSnapshotReader reader;
  @Autowired private PausingSnapshotRepository repository;

  @Test
  void aChangeCommittedWhileASnapshotIsReadWaitsForTheNextSnapshot() throws Exception {
    UUID sourceId = UUID.randomUUID();
    jdbcTemplate.update(
        "INSERT INTO geo.object_group (source, group_key, name, locked) VALUES (?, ?, ?, false)",
        sourceId,
        KEY,
        "Alpha");
    insertMembership(sourceId, "object-1");
    jdbcTemplate.update(
        "INSERT INTO geo.object_group_revision (source, revision) VALUES (?, 1)", sourceId);

    var reading = CompletableFuture.supplyAsync(() -> reader.read(sourceId));
    repository.awaitRevisionRead();
    insertMembership(sourceId, "object-2");
    jdbcTemplate.update(
        "UPDATE geo.object_group_revision SET revision = 2 WHERE source = ?", sourceId);
    repository.resume();

    var during = reading.get(WAIT_SECONDS, TimeUnit.SECONDS);
    assertThat(during.revision()).isEqualTo(1);
    assertThat(during.memberships())
        .containsExactly(new ObjectGroupMembers(KEY, List.of("object-1")));

    var after = reader.read(sourceId);
    assertThat(after.revision()).isEqualTo(2);
    assertThat(after.memberships())
        .containsExactly(new ObjectGroupMembers(KEY, List.of("object-1", "object-2")));
  }

  private void insertMembership(UUID sourceId, String objectId) {
    jdbcTemplate.update(
        "INSERT INTO geo.object_group_membership (source, group_key, object_id) VALUES (?, ?, ?)",
        sourceId,
        KEY,
        objectId);
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class PausingRepositoryConfig {

    @Bean
    @Primary
    PausingSnapshotRepository pausingSnapshotRepository(
        @Qualifier("objectGroupSnapshotJpaRepository")
            ObjectGroupSnapshotJpaRepository repository) {
      return new PausingSnapshotRepository(repository);
    }
  }

  /**
   * Reads through the real repository, but holds the first snapshot read just after its revision,
   * inside its transaction, until the test resumes it.
   */
  static final class PausingSnapshotRepository implements ObjectGroupSnapshotJpaRepository {

    private final ObjectGroupSnapshotJpaRepository repository;
    private final CountDownLatch revisionRead = new CountDownLatch(1);
    private final CountDownLatch resumed = new CountDownLatch(1);

    PausingSnapshotRepository(ObjectGroupSnapshotJpaRepository repository) {
      this.repository = repository;
    }

    void awaitRevisionRead() throws InterruptedException {
      assertThat(revisionRead.await(WAIT_SECONDS, TimeUnit.SECONDS))
          .as("the snapshot read its revision")
          .isTrue();
    }

    void resume() {
      resumed.countDown();
    }

    @Override
    public Optional<Long> findRevision(UUID source) {
      var revision = repository.findRevision(source);
      revisionRead.countDown();
      try {
        if (!resumed.await(WAIT_SECONDS, TimeUnit.SECONDS)) {
          throw new IllegalStateException("The test never resumed the snapshot read");
        }
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        throw new IllegalStateException("Interrupted while the snapshot read was held", e);
      }
      return revision;
    }

    @Override
    public List<SnapshotGroup> findLiveGroups(UUID source) {
      return repository.findLiveGroups(source);
    }

    @Override
    public List<SnapshotMembership> findLiveMemberships(UUID source) {
      return repository.findLiveMemberships(source);
    }
  }
}
