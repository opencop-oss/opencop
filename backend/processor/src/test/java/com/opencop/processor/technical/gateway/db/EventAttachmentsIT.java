// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.gateway.db;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.github.benmanes.caffeine.cache.Caffeine;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.policy.media.ContentMediaIdPolicy;
import com.opencop.core.sdk.component.database.AbstractDatabaseIT;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.UrlAttachment;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentRepository;
import com.opencop.core.sdk.ports.gateway.media.MediaUrlRepository;
import com.opencop.core.sdk.ports.integration.connection.media.MediaAttachment;
import com.opencop.core.sdk.technical.gateway.db.media.EventAttachmentEntity;
import com.opencop.core.sdk.technical.gateway.db.media.EventAttachmentJpaRepository;
import com.opencop.core.sdk.technical.gateway.db.media.JpaEventAttachmentRepository;
import com.opencop.core.sdk.technical.gateway.db.media.JpaMediaUrlRepository;
import com.opencop.core.sdk.technical.gateway.db.media.MediaAttachmentEntity;
import com.opencop.core.sdk.technical.gateway.db.media.MediaAttachmentJpaRepository;
import com.opencop.core.sdk.technical.gateway.db.media.MediaUrlEntity;
import com.opencop.core.sdk.technical.gateway.db.media.MediaUrlJpaRepository;
import com.opencop.core.sdk.technical.gateway.media.JdbcKeptMediaFiles;
import com.opencop.processor.business.model.event.ReportedFiles;
import com.opencop.processor.business.model.event.ReportedUrls;
import com.opencop.processor.business.usecase.event.ReportedAttachmentRules;
import com.opencop.processor.business.usecase.event.ReportedFileAttachments;
import com.opencop.processor.business.usecase.event.ReportedUrlAttachments;
import com.opencop.processor.business.usecase.event.SourceStreamAttachments;
import com.opencop.processor.business.usecase.event.StreamKindResolver;
import com.opencop.processor.component.support.ProcessorComponentTestDatabaseConfig;
import com.opencop.processor.ports.gateway.db.DataSourceTransportGateway;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisReactiveAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisRepositoriesAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Both attachment flows against the media tables, each writing its own rows. */
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
@SpringBootTest(
    webEnvironment = WebEnvironment.NONE,
    classes = {EventAttachmentsIT.TestApplication.class, EventAttachmentsIT.TestContext.class})
class EventAttachmentsIT extends AbstractDatabaseIT {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
  private static final String OBJECT_ID = "track-42";
  private static final String RTSP_URL = "rtsp://camera.test/stream";
  private static final UUID INTEGRATION_ID =
      UUID.fromString("00000000-0000-0000-0000-0000000000a1");
  private static final int MAX_PER_EVENT = 20;

  @Autowired private SourceStreamAttachments streamAttachments;
  @Autowired private ReportedUrlAttachments urlAttachments;
  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private EventAttachmentRepository eventAttachmentRepository;
  @Autowired private ConnectionWriteGuard guard;
  @Autowired private PlatformTransactionManager transactionManager;

  @BeforeEach
  void setUp() {
    jdbcTemplate.execute("TRUNCATE TABLE media_attachment CASCADE");
  }

  @AfterEach
  void tearDown() {
    jdbcTemplate.execute("TRUNCATE TABLE media_attachment CASCADE");
  }

  @Test
  void attachFromRecord_createsAllThreeRows_forRtspSource() {
    streamAttachments.attachFromRecord(SOURCE_ID, OBJECT_ID);

    assertThat(countRows("SELECT COUNT(*) FROM media_attachment")).isEqualTo(1);
    assertThat(
            jdbcTemplate.queryForList(
                "SELECT stream_kind FROM media_url WHERE url = ?", String.class, RTSP_URL))
        .containsExactly("RTSP");
    assertThat(countRows("SELECT COUNT(*) FROM media_url")).isEqualTo(1);
    assertThat(
            countRows(
                "SELECT COUNT(*) FROM event_attachment WHERE source_id = ? AND object_id = ?",
                SOURCE_ID,
                OBJECT_ID))
        .isEqualTo(1);
  }

  @Test
  void attachFromRecord_isIdempotent_doesNotDuplicateRows() {
    streamAttachments.attachFromRecord(SOURCE_ID, OBJECT_ID);
    streamAttachments.attachFromRecord(SOURCE_ID, OBJECT_ID);

    assertThat(countRows("SELECT COUNT(*) FROM media_attachment")).isEqualTo(1);
    assertThat(countRows("SELECT COUNT(*) FROM event_attachment WHERE source_id = ?", SOURCE_ID))
        .isEqualTo(1);
  }

  @Test
  void attachBatch_persistsProbedKindAndAddsEachDistinctUrlOnce() {
    attachReported("cam-1", "https://172.28.1.14/stream/abc");
    attachReported("cam-1", "https://172.28.1.14/stream/abc");
    attachReported("cam-1", "https://172.28.1.14/stream/other");

    assertThat(countRows("SELECT COUNT(*) FROM media_url")).isEqualTo(2);
    assertThat(
            jdbcTemplate.queryForList("SELECT DISTINCT stream_kind FROM media_url", String.class))
        .containsExactly("MPEGTS");
    assertThat(
            countRows(
                "SELECT COUNT(*) FROM event_attachment WHERE source_id = ? AND object_id = ?",
                SOURCE_ID,
                "cam-1"))
        .isEqualTo(2);
  }

  @Test
  void attachBatch_attachesRtspWithoutProbing() {
    attachReported("cam-2", "rtsp://camera.test/live");

    assertThat(jdbcTemplate.queryForObject("SELECT stream_kind FROM media_url", String.class))
        .isEqualTo("RTSP");
  }

  /** A batch tried again, as after it failed to publish, links nothing twice. */
  @Test
  void linkBatch_triedAgainLinksNothingTwice() {
    var photo = keptFile("a");

    linkInOneTransaction(fileAttachments(guard), reported(SOURCE_ID, photo));
    linkInOneTransaction(fileAttachments(guard), reported(SOURCE_ID, photo));

    assertThat(linksOf(OBJECT_ID)).isOne();
  }

  /** The same per-event limit operators have: one below it, two files link only the first. */
  @Test
  void linkBatch_twoFilesForAnEventOneBelowItsLimitLinkOne() {
    for (var index = 0; index < MAX_PER_EVENT - 1; index++) {
      jdbcTemplate.update(
          "INSERT INTO event_attachment (source_id, object_id, attachment_id) VALUES (?, ?, ?)",
          SOURCE_ID,
          OBJECT_ID,
          ContentMediaIdPolicy.sourceFileId(SOURCE_ID, keptFile("old-" + index)));
    }

    linkInOneTransaction(
        fileAttachments(guard), reported(SOURCE_ID, keptFile("first"), keptFile("second")));

    assertThat(linksOf(OBJECT_ID)).isEqualTo(MAX_PER_EVENT);
  }

  /**
   * Links are made in the batch's transaction: a batch failing after one report's files were
   * linked, here on its next report's source, links none of them.
   */
  @Test
  void linkBatch_aBatchFailingPartWayLinksNothing() {
    var otherSource = UUID.fromString("00000000-0000-0000-0000-000000000002");
    var failing = mock(ConnectionWriteGuard.class);
    when(failing.hold(SOURCE_ID))
        .thenReturn(Optional.of(new HeldConnection(false, INTEGRATION_ID)));
    when(failing.hold(otherSource)).thenThrow(new IllegalStateException("The database is away"));
    var batch = List.of(reported(SOURCE_ID, keptFile("a")), reported(otherSource, "b".repeat(64)));

    assertThatThrownBy(
            () ->
                new TransactionTemplate(transactionManager)
                    .executeWithoutResult(_ -> fileAttachments(failing).linkBatch(batch)))
        .isInstanceOf(IllegalStateException.class);

    assertThat(linksOf(OBJECT_ID)).isZero();
  }

  private ReportedFileAttachments fileAttachments(ConnectionWriteGuard writeGuard) {
    return new ReportedFileAttachments(
        new ReportedAttachmentRules(writeGuard, MAX_PER_EVENT),
        new JdbcKeptMediaFiles(jdbcTemplate),
        eventAttachmentRepository);
  }

  private void linkInOneTransaction(ReportedFileAttachments attachments, ReportedFiles report) {
    new TransactionTemplate(transactionManager)
        .executeWithoutResult(_ -> attachments.linkBatch(List.of(report)));
  }

  private static ReportedFiles reported(UUID sourceId, String... sha256s) {
    var attachments = new ArrayList<MediaAttachment>();
    for (var sha256 : sha256s) {
      attachments.add(new MediaAttachment(OBJECT_ID, sha256));
    }
    return new ReportedFiles(sourceId, INTEGRATION_ID, attachments);
  }

  /** A file the source keeps, as a task kept it, named by a SHA-256 the seed makes; returns it. */
  private String keptFile(String seed) {
    var sha256 = "%064x".formatted(seed.hashCode());
    var mediaId = ContentMediaIdPolicy.sourceFileId(SOURCE_ID, sha256);
    jdbcTemplate.update(
        """
        INSERT INTO media_attachment (id, creator_id, owner_id, access, created_at, usage)
        VALUES (?, NULL, NULL, CAST('SCOPED' AS media_access), now(),
                CAST('EVENT_DETAIL' AS media_usage))
        """,
        mediaId);
    jdbcTemplate.update(
        """
        INSERT INTO media_file (id, blob_key, original_filename, content_type, size_bytes, mime_type)
        VALUES (?, ?, ?, CAST('IMAGE' AS media_content_type), 1, 'image/jpeg')
        """,
        mediaId,
        "media/" + mediaId,
        seed + ".jpg");
    return sha256;
  }

  private int linksOf(String objectId) {
    return countRows(
        "SELECT COUNT(*) FROM event_attachment WHERE source_id = ? AND object_id = ?",
        SOURCE_ID,
        objectId);
  }

  private void attachReported(String objectId, String url) {
    urlAttachments.attachBatch(
        List.of(
            new ReportedUrls(
                SOURCE_ID, INTEGRATION_ID, List.of(new UrlAttachment(objectId, url)))));
  }

  private int countRows(String sql, Object... args) {
    var result = jdbcTemplate.queryForObject(sql, Integer.class, args);
    return result != null ? result : 0;
  }

  @SpringBootConfiguration
  @EnableAutoConfiguration(
      exclude = {
        DataRedisAutoConfiguration.class,
        DataRedisReactiveAutoConfiguration.class,
        DataRedisRepositoriesAutoConfiguration.class
      })
  @EntityScan(
      basePackageClasses = {
        MediaAttachmentEntity.class,
        MediaUrlEntity.class,
        EventAttachmentEntity.class
      })
  @EnableJpaRepositories(
      basePackageClasses = {
        MediaAttachmentJpaRepository.class,
        MediaUrlJpaRepository.class,
        EventAttachmentJpaRepository.class
      })
  @Import({
    JpaMediaUrlRepository.class,
    JpaEventAttachmentRepository.class,
    ProcessorComponentTestDatabaseConfig.class
  })
  static class TestApplication {}

  @TestConfiguration
  static class TestContext {

    @Bean
    DataSourceTransportGateway dataSourceTransportGateway() {
      var gateway = mock(DataSourceTransportGateway.class);
      when(gateway.getRtspUrl(any())).thenReturn(Optional.of(RTSP_URL));
      return gateway;
    }

    /** Every source the test attaches to is live and bound to the reporting integration. */
    @Bean
    ConnectionWriteGuard connectionWriteGuard() {
      var guard = mock(ConnectionWriteGuard.class);
      when(guard.hold(any())).thenReturn(Optional.of(new HeldConnection(false, INTEGRATION_ID)));
      return guard;
    }

    @Bean
    SourceStreamAttachments sourceStreamAttachments(
        DataSourceTransportGateway gateway,
        MediaUrlRepository mediaUrlRepository,
        EventAttachmentRepository eventAttachmentRepository) {
      return new SourceStreamAttachments(
          gateway,
          mediaUrlRepository,
          eventAttachmentRepository,
          Caffeine.newBuilder().build(),
          Caffeine.newBuilder().build());
    }

    @Bean
    ReportedUrlAttachments reportedUrlAttachments(
        MediaUrlRepository mediaUrlRepository,
        EventAttachmentRepository eventAttachmentRepository,
        PlatformTransactionManager transactionManager,
        ConnectionWriteGuard guard) {
      var resolver =
          new StreamKindResolver(
              uri -> Optional.of("video/mp2t"),
              Runnable::run,
              Caffeine.newBuilder().build(),
              Duration.ofSeconds(5));
      return new ReportedUrlAttachments(
          mediaUrlRepository,
          eventAttachmentRepository,
          Caffeine.newBuilder().build(),
          resolver,
          new TransactionTemplate(transactionManager),
          new ReportedAttachmentRules(guard, 20));
    }
  }
}
