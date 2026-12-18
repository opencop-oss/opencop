// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.config;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.opencop.core.sdk.model.media.StreamKind;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentRepository;
import com.opencop.core.sdk.ports.gateway.media.MediaUrlRepository;
import com.opencop.processor.business.usecase.event.ReportedAttachmentRules;
import com.opencop.processor.business.usecase.event.ReportedUrlAttachments;
import com.opencop.processor.business.usecase.event.SourceStreamAttachments;
import com.opencop.processor.business.usecase.event.StreamKindResolver;
import com.opencop.processor.ports.gateway.db.DataSourceTransportGateway;
import com.opencop.processor.technical.gateway.db.DataSourceTransportReader;
import com.opencop.processor.technical.gateway.db.PostGisFeatureRecordMapper;
import com.opencop.processor.technical.gateway.db.PostGisService;
import com.opencop.processor.technical.gateway.http.HttpContentTypeProbe;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

@Configuration
@EnableTransactionManagement
@Import(ReportedAttachmentRulesConfig.class)
public class PostGisConfig {

  /**
   * How long an attachment claim, a source's stream URL and a probed stream kind are kept: long
   * enough to keep a busy feed off the database and the network, short enough to see a change soon.
   */
  private static final Duration ATTACHMENT_CACHE_WINDOW = Duration.ofMinutes(1);

  private static final String ATTACHMENT_CACHE_MAX_SIZE =
      "${opencop.processor.attachment-cache.max-size:100000}";

  @Bean
  DataSourceTransportGateway dataSourceTransportGateway(
      NamedParameterJdbcTemplate jdbc, ObjectMapper objectMapper) {
    return new DataSourceTransportReader(jdbc, objectMapper);
  }

  // Named explicitly: beans here are otherwise registered under a class-qualified name, and the
  // resolver bean looks this one up by @Qualifier.
  @Bean(name = "streamProbeExecutor", destroyMethod = "shutdownNow")
  ExecutorService streamProbeExecutor(
      @Value("${opencop.processor.stream-probe.threads:8}") int threads,
      @Value("${opencop.processor.stream-probe.queue-size:256}") int queueSize) {
    // Bounded, and rejecting when full: a flood of distinct URLs must not queue without limit.
    return new ThreadPoolExecutor(
        threads,
        threads,
        0L,
        TimeUnit.MILLISECONDS,
        new ArrayBlockingQueue<>(queueSize),
        Thread.ofPlatform().name("stream-probe-", 0).daemon().factory(),
        new ThreadPoolExecutor.AbortPolicy());
  }

  @Bean
  StreamKindResolver streamKindResolver(
      @Qualifier("streamProbeExecutor") ExecutorService streamProbeExecutor,
      @Value("${opencop.processor.stream-probe.timeout-ms:3000}") int timeoutMillis,
      @Value(ATTACHMENT_CACHE_MAX_SIZE) long maxSize) {
    Cache<String, CompletableFuture<Optional<StreamKind>>> cache = attachmentCache(maxSize);
    return new StreamKindResolver(
        new HttpContentTypeProbe(timeoutMillis),
        streamProbeExecutor,
        cache,
        Duration.ofMillis(2L * timeoutMillis));
  }

  @Bean
  SourceStreamAttachments sourceStreamAttachments(
      DataSourceTransportGateway dataSourceTransportGateway,
      MediaUrlRepository mediaUrlRepository,
      EventAttachmentRepository eventAttachmentRepository,
      @Value(ATTACHMENT_CACHE_MAX_SIZE) long maxSize) {
    return new SourceStreamAttachments(
        dataSourceTransportGateway,
        mediaUrlRepository,
        eventAttachmentRepository,
        attachmentCache(maxSize),
        attachmentCache(maxSize));
  }

  @Bean
  ReportedUrlAttachments reportedUrlAttachments(
      MediaUrlRepository mediaUrlRepository,
      EventAttachmentRepository eventAttachmentRepository,
      StreamKindResolver streamKindResolver,
      PlatformTransactionManager transactionManager,
      ReportedAttachmentRules reportedAttachmentRules,
      @Value(ATTACHMENT_CACHE_MAX_SIZE) long maxSize) {
    return new ReportedUrlAttachments(
        mediaUrlRepository,
        eventAttachmentRepository,
        attachmentCache(maxSize),
        streamKindResolver,
        new TransactionTemplate(transactionManager),
        reportedAttachmentRules);
  }

  private static <K, V> Cache<K, V> attachmentCache(long maxSize) {
    return Caffeine.newBuilder()
        .maximumSize(maxSize)
        .expireAfterWrite(ATTACHMENT_CACHE_WINDOW)
        .build();
  }

  @Bean
  PostGisFeatureRecordMapper postGisFeatureRecordMapper(ObjectMapper objectMapper) {
    return new PostGisFeatureRecordMapper(objectMapper);
  }

  @Bean
  PostGisService postGisService(
      final DataSource dataSource, final PostGisFeatureRecordMapper postGisFeatureRecordMapper) {
    return new PostGisService(dataSource, postGisFeatureRecordMapper);
  }

  @Bean
  DataSource create(
      @Value("${spring.datasource.url}") String url,
      @Value("${spring.datasource.username}") String username,
      @Value("${spring.datasource.password}") String password) {

    HikariConfig cfg = getHikariConfig(url, username, password);

    // Postgres driver optimizations
    cfg.addDataSourceProperty("reWriteBatchedInserts", "true"); // faster batch INSERT
    cfg.addDataSourceProperty("tcpKeepAlive", "true");
    cfg.addDataSourceProperty("sslmode", "disable");

    return new HikariDataSource(cfg);
  }

  private static HikariConfig getHikariConfig(String url, String username, String password) {
    HikariConfig cfg = new HikariConfig();
    cfg.setJdbcUrl(url);
    cfg.setUsername(username);
    cfg.setPassword(password);

    int maxPool = 8;
    int minIdle = 1;
    cfg.setMaximumPoolSize(maxPool);
    cfg.setMinimumIdle(minIdle);

    cfg.setConnectionTimeout(10_000); // ms
    cfg.setValidationTimeout(3_000);
    cfg.setInitializationFailTimeout(-1);

    // Keep-alive/health
    cfg.setIdleTimeout(240_000); // 4m
    cfg.setMaxLifetime(1_800_000); // 30m

    return cfg;
  }
}
