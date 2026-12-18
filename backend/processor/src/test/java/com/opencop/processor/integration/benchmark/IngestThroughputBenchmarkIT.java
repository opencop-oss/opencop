// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.integration.benchmark;

import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.OBJECT_ID;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.SOURCE_ID;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.opencop.core.sdk.technical.gateway.broker.kafka.KafkaNaming;
import com.opencop.core.sdk.technical.gateway.db.FlywayGeoFeaturesPlaceholders;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import com.opencop.processor.integration.benchmark.BenchmarkWorkload.SourceMessage;
import com.opencop.processor.integration.benchmark.PipelineProgress.Stage;
import com.opencop.processor.integration.benchmark.PipelineProgress.StageTiming;
import com.opencop.processor.integration.benchmark.plugin.BenchmarkIngressMapper;
import com.opencop.processor.integration.benchmark.plugin.BenchmarkIntegration;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.sql.Array;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.AdminClientConfig;
import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.producer.KafkaProducer;
import org.apache.kafka.clients.producer.ProducerConfig;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.serialization.ByteArraySerializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/**
 * Measures how fast the processor maps, validates, caches and persists live connection traffic.
 *
 * <p>The real processor application runs against Kafka, Postgres (with PostGIS) and Redis in their
 * own containers, reached through latency proxies, with the consumer settings from its own {@code
 * application.yml}. Each scenario publishes a backlog the way a connection does and times how long
 * each stage takes to drain it, read from consumer group offsets.
 *
 * <p>Opt-in: run with {@code -Dopencop.ingest.benchmark.enabled=true}. Sizes can be overridden with
 * the {@code opencop.ingest.benchmark.*} properties declared below.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class IngestThroughputBenchmarkIT {

  private static final Logger log = LoggerFactory.getLogger(IngestThroughputBenchmarkIT.class);

  private static final String PROPERTY_PREFIX = "opencop.ingest.benchmark.";
  private static final String ENABLED_PROPERTY = PROPERTY_PREFIX + "enabled";
  private static final String PROFILES_PROPERTY = PROPERTY_PREFIX + "profiles";
  private static final int RECORDS = Integer.getInteger(PROPERTY_PREFIX + "records", 100_000);
  private static final int WARMUP_RECORDS =
      Integer.getInteger(PROPERTY_PREFIX + "warmup-records", 20_000);
  private static final int REPETITIONS = Integer.getInteger(PROPERTY_PREFIX + "repetitions", 5);
  // Once at startup, before any scenario, so the processor's JIT is warm for the first scenario
  // as for the last; each scenario still warms up its own workload.
  private static final int PROCESS_WARMUP_RECORDS =
      Integer.getInteger(PROPERTY_PREFIX + "process-warmup-records", 200_000);
  private static final double PERCENT = 100.0;
  private static final int MANY_SOURCES = Integer.getInteger(PROPERTY_PREFIX + "sources", 50);
  private static final int OBJECTS_PER_SOURCE =
      Integer.getInteger(PROPERTY_PREFIX + "objects-per-source", 200);
  private static final int GROUPS_PER_SOURCE =
      Integer.getInteger(PROPERTY_PREFIX + "groups-per-source", 5);
  private static final int RETIRING_MEMBERS =
      Integer.getInteger(PROPERTY_PREFIX + "retiring-members", 10_000);
  private static final Set<LatencyProfile> PROFILES = selectedProfiles();
  private static final Duration DRAIN_TIMEOUT = Duration.ofMinutes(15);
  private static final Duration STARTUP_TIMEOUT = Duration.ofMinutes(3);
  // Spacing keeps every update of one object strictly newer than the last at millisecond
  // precision, which the cache's last-write-wins rule compares, even with a single source.
  private static final Duration EVENT_TIME_STEP = Duration.of(100, ChronoUnit.MICROS);

  private static final String RAW_TOPIC = KafkaNaming.RAW_TOPIC;
  private static final String RAW_DLT_TOPIC = RAW_TOPIC + KafkaNaming.DLT_SUFFIX;
  private static final String MAPPED_TOPIC = "opencop.geo.mapped";
  private static final String VALIDATED_TOPIC = "opencop.geo.validated";
  // Consumer groups take their names from the listener ids, which override the configured ids.
  private static final Stage RAW = Stage.first("raw", "rawEventConsumer", RAW_TOPIC);
  private static final Stage VALIDATION =
      RAW.then("validation", "validationEventConsumer", MAPPED_TOPIC);
  private static final Stage REAL_TIME =
      VALIDATION.then("real-time", "realTimeConsumer", VALIDATED_TOPIC);
  private static final Stage PERSIST =
      VALIDATION.then("persist", "persistConsumer", VALIDATED_TOPIC);
  private static final List<Stage> STAGES = List.of(RAW, VALIDATION, REAL_TIME, PERSIST);
  // Membership changes stop at the raw stage: it records them and publishes nothing on.
  private static final List<Stage> RAW_ONLY = List.of(RAW);
  private static final String UUID_ARRAY_TYPE = "uuid";
  private static final short REPLICATION_FACTOR = 1;
  private static final int LATENCY_PROBES = 100;
  private static final String PROBE_QUERY = "SELECT 1";
  // Probes must show at least this share of the profile's added round trip, proving the processor's
  // dependencies really sit behind the latency proxies.
  private static final double LATENCY_FLOOR_SHARE = 0.8;
  private static final double NANOS_PER_SECOND = 1_000_000_000.0;
  private static final double NANOS_PER_MILLI = 1_000_000.0;
  private static final Path PROCESSOR_LOG = Path.of("target", "ingest-benchmark", "processor.log");
  private static final String RETIRING_GROUP_PREFIX = "retiring-";
  private static final Path PLUGIN_DIRECTORY = Path.of("target", "ingest-benchmark", "plugin");

  private static final String POSTGIS_EXTENSION_SQL = "CREATE EXTENSION IF NOT EXISTS postgis;";
  private static final String GEOM_TYPE = "geometry(GeometryZ, 4326) NOT NULL";
  private static final String GEOM_INDEX_SQL =
      "CREATE INDEX IF NOT EXISTS geofeatures_geom_gist ON geo.features USING GIST (geom);";

  // Well-known Azurite development credentials; the benchmark never reaches blob storage.
  private static final String BLOB_ACCOUNT = "devstoreaccount1";
  private static final String BLOB_KEY =
      "Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==";
  private static final String BLOB_ENDPOINT = "http://127.0.0.1:10000/" + BLOB_ACCOUNT;

  private final AtomicLong sequence = new AtomicLong();
  private final Instant eventTimeBase = Instant.now();

  private BenchmarkEnvironment environment;
  private ProcessorProcess processor;
  private Admin admin;
  private KafkaProducer<String, byte[]> connection;
  private JdbcTemplate jdbc;
  private PipelineProgress progress;
  private BenchmarkWorkload manySources;
  private BenchmarkWorkload oneSource;
  private BenchmarkWorkload groupedSources;
  private BenchmarkWorkload churningSources;
  private final Set<BenchmarkWorkload> joined = new HashSet<>();
  private UUID retiringSource;

  @BeforeAll
  void startEnvironment() throws Exception {
    assumeTrue(Boolean.getBoolean(ENABLED_PROPERTY), "Enable with -D" + ENABLED_PROPERTY + "=true");
    environment = BenchmarkEnvironment.start();
    jdbc = new JdbcTemplate(directDataSource());
    migrate();
    manySources = BenchmarkWorkload.ungrouped(seedSources(MANY_SOURCES), OBJECTS_PER_SOURCE);
    oneSource = BenchmarkWorkload.ungrouped(seedSources(1), OBJECTS_PER_SOURCE);
    groupedSources =
        BenchmarkWorkload.grouped(seedSources(MANY_SOURCES), OBJECTS_PER_SOURCE, GROUPS_PER_SOURCE);
    churningSources =
        BenchmarkWorkload.membershipChurn(
            seedSources(MANY_SOURCES), OBJECTS_PER_SOURCE, GROUPS_PER_SOURCE);
    retiringSource = seedSources(1).getFirst();
    admin =
        Admin.create(
            Map.of(AdminClientConfig.BOOTSTRAP_SERVERS_CONFIG, environment.directKafkaBootstrap()));
    createPipelineTopics();
    connection = connectionProducer();
    processor = startProcessor();
    progress = new PipelineProgress(admin, STAGES);
    progress.awaitStableGroups(STARTUP_TIMEOUT);
    drain(manySources, PROCESS_WARMUP_RECORDS);
  }

  @AfterAll
  void stopEnvironment() throws InterruptedException {
    if (processor != null) {
      processor.close();
    }
    if (connection != null) {
      connection.close();
    }
    if (admin != null) {
      admin.close();
    }
    if (environment != null) {
      environment.close();
    }
  }

  /** Scenario A: ungrouped traffic spread over many connections, the common shape of ingest. */
  @ParameterizedTest
  @EnumSource(LatencyProfile.class)
  void manySourcesWithoutGroups(LatencyProfile profile) throws Exception {
    run("A many sources, no groups", manySources, profile);
  }

  /** Scenario B: a single busy connection, which bounds what one connection can push through. */
  @ParameterizedTest
  @EnumSource(LatencyProfile.class)
  void oneBusySourceWithoutGroups(LatencyProfile profile) throws Exception {
    run("B one busy source, no groups", oneSource, profile);
  }

  /**
   * Scenario C: the traffic of scenario A, but every object belongs to an Object Group, to compare
   * with A: memberships are recorded apart from the objects they group.
   */
  @ParameterizedTest
  @EnumSource(LatencyProfile.class)
  void manySourcesWithGroups(LatencyProfile profile) throws Exception {
    assumeTrue(PROFILES.contains(profile), profile + " not selected by -D" + PROFILES_PROPERTY);
    joinOnce(groupedSources);
    run("C many sources, grouped", groupedSources, profile);
  }

  /**
   * Scenario D: retiring one Object Group of many members, timed from the retirement until its
   * memberships have ended. Its objects are left as they are, so only the raw stage has anything to
   * do.
   */
  @ParameterizedTest
  @EnumSource(LatencyProfile.class)
  void retiringALargeGroup(LatencyProfile profile) throws Exception {
    assumeTrue(PROFILES.contains(profile), profile + " not selected by -D" + PROFILES_PROPERTY);
    processor.requireAlive();
    environment.applyLatency(profile);
    assertLatencyApplied(profile);
    var samples = new ArrayList<Map<Stage, StageTiming>>();
    for (var repetition = 0; repetition < REPETITIONS; repetition++) {
      // Retiring ends every membership in the group, so each repetition fills a group of its own.
      var group = RETIRING_GROUP_PREFIX + profile + "-" + repetition;
      drain(retiringGroupMembers(group));
      var persistedBefore = persistedRows(List.of(retiringSource));
      var positions = progress.positions();
      var start = System.nanoTime();
      publish(
          List.of(
              new SourceMessage(
                  retiringSource,
                  BenchmarkWorkload.command(BenchmarkIngressMapper.RETIRE, group))));
      samples.add(progress.awaitDrained(positions, start, DRAIN_TIMEOUT, RAW_ONLY));
      assertThat(persistedRows(List.of(retiringSource)) - persistedBefore)
          .as("no member is touched by its group's retirement")
          .isZero();
      assertThat(memberships(retiringSource, group))
          .as("every membership in the group has ended")
          .isZero();
    }
    // End to end only: one small record leaves the raw stage busy for less than a progress poll,
    // and
    // its end-to-end time includes the raw consumer's wait for a fuller fetch.
    report("D retiring one group", profile, RETIRING_MEMBERS, "members", samples, false);
  }

  /**
   * Scenario E: nothing but membership changes over many connections, each object leaving its group
   * and joining it again in turn, to time how fast memberships are recorded.
   */
  @ParameterizedTest
  @EnumSource(LatencyProfile.class)
  void manySourcesWithMembershipChurn(LatencyProfile profile) throws Exception {
    assumeTrue(PROFILES.contains(profile), profile + " not selected by -D" + PROFILES_PROPERTY);
    joinOnce(churningSources);
    run("E membership churn", churningSources, profile);
  }

  /** The group's members, freshly reported so they are live, then joining the group. */
  private List<SourceMessage> retiringGroupMembers(String group) {
    var messages = new ArrayList<SourceMessage>();
    var now = System.currentTimeMillis();
    for (var member = 0; member < RETIRING_MEMBERS; member++) {
      messages.add(
          new SourceMessage(
              retiringSource,
              BenchmarkWorkload.command(
                  BenchmarkIngressMapper.OBJECT,
                  BenchmarkWorkload.objectId(0, member),
                  String.valueOf(BenchmarkWorkload.BASE_LATITUDE),
                  String.valueOf(BenchmarkWorkload.BASE_LONGITUDE),
                  String.valueOf(now))));
    }
    for (var member = 0; member < RETIRING_MEMBERS; member++) {
      messages.add(
          new SourceMessage(
              retiringSource,
              BenchmarkWorkload.command(
                  BenchmarkIngressMapper.JOIN, BenchmarkWorkload.objectId(0, member), group)));
    }
    return messages;
  }

  private void run(String scenario, BenchmarkWorkload workload, LatencyProfile profile)
      throws Exception {
    assumeTrue(PROFILES.contains(profile), profile + " not selected by -D" + PROFILES_PROPERTY);
    processor.requireAlive();
    environment.applyLatency(profile);
    assertLatencyApplied(profile);
    drain(workload, WARMUP_RECORDS);
    var samples = new ArrayList<Map<Stage, StageTiming>>();
    for (var repetition = 0; repetition < REPETITIONS; repetition++) {
      samples.add(measure(workload));
    }
    report(scenario, profile, RECORDS, "records", samples, true);
  }

  /**
   * Publishes one backlog and returns, per stage it reaches, how long after publishing began it
   * drained. Every object update is persisted, and a membership change persists nothing but its
   * membership.
   */
  private Map<Stage, StageTiming> measure(BenchmarkWorkload workload) throws Exception {
    var persistedBefore = persistedRows(workload.sourceIds());
    var deadLettersBefore = progress.published(RAW_DLT_TOPIC);
    var positions = progress.positions();
    var start = System.nanoTime();
    var objectUpdates = publish(workload, RECORDS);
    var timings = progress.awaitDrained(positions, start, DRAIN_TIMEOUT, stagesReachedBy(workload));
    var persisted = persistedRows(workload.sourceIds()) - persistedBefore;
    assertThat(persisted)
        .as("every published object update is mapped, validated and persisted")
        .isEqualTo(objectUpdates);
    assertThat(progress.published(RAW_DLT_TOPIC))
        .as("no raw record is dead-lettered")
        .isEqualTo(deadLettersBefore);
    if (!workload.reportsObjects()) {
      // The memberships left are those of the last turn, which the run must cover whole.
      assertThat((long) RECORDS).isGreaterThanOrEqualTo(workload.objectCount());
      assertThat(memberships(workload.sourceIds()))
          .as("each object's last membership change is recorded")
          .isEqualTo(workload.membershipsAfter(sequence.get()));
    }
    return timings;
  }

  private static List<Stage> stagesReachedBy(BenchmarkWorkload workload) {
    if (workload.reportsObjects()) {
      return STAGES;
    }
    return RAW_ONLY;
  }

  /** Every object of the workload joins its group, once, before the first run that needs it. */
  private void joinOnce(BenchmarkWorkload workload) throws Exception {
    if (joined.add(workload)) {
      drain(workload.memberships(), RAW_ONLY);
    }
  }

  private void drain(BenchmarkWorkload workload, int records) throws Exception {
    var positions = progress.positions();
    var start = System.nanoTime();
    publish(workload, records);
    progress.awaitDrained(positions, start, DRAIN_TIMEOUT, stagesReachedBy(workload));
  }

  private void drain(List<SourceMessage> messages) throws Exception {
    drain(messages, STAGES);
  }

  private void drain(List<SourceMessage> messages, List<Stage> reached) throws Exception {
    var positions = progress.positions();
    var start = System.nanoTime();
    publish(messages);
    progress.awaitDrained(positions, start, DRAIN_TIMEOUT, reached);
  }

  /**
   * Publishes like a connection does: keyed by source, with the source and a fresh object id.
   *
   * @return how many of the messages were object updates
   */
  private long publish(BenchmarkWorkload workload, int records) {
    var objectUpdates = 0L;
    for (var i = 0; i < records; i++) {
      var next = sequence.getAndIncrement();
      var eventTime = eventTimeBase.plus(EVENT_TIME_STEP.multipliedBy(next));
      send(workload.sourceOf(next), workload.message(next, eventTime));
      if (workload.reportsObjects()) {
        objectUpdates++;
      }
    }
    connection.flush();
    return objectUpdates;
  }

  private void publish(List<SourceMessage> messages) {
    messages.forEach(message -> send(message.source(), message.payload()));
    connection.flush();
  }

  private void send(UUID sourceId, byte[] payload) {
    var source = sourceId.toString();
    var producerRecord = new ProducerRecord<String, byte[]>(RAW_TOPIC, source, payload);
    producerRecord.headers().add(SOURCE_ID.getName(), utf8(source));
    producerRecord.headers().add(OBJECT_ID.getName(), utf8(UUID.randomUUID().toString()));
    connection.send(producerRecord);
  }

  private void assertLatencyApplied(LatencyProfile profile) throws SQLException {
    try (var sql =
            DriverManager.getConnection(
                environment.proxiedJdbcUrl(),
                BenchmarkEnvironment.DATABASE_USER,
                BenchmarkEnvironment.DATABASE_PASSWORD);
        var statement = sql.createStatement()) {
      statement.execute(PROBE_QUERY);
      var start = System.nanoTime();
      for (var probe = 0; probe < LATENCY_PROBES; probe++) {
        statement.execute(PROBE_QUERY);
      }
      var averageMillis = (System.nanoTime() - start) / NANOS_PER_MILLI / LATENCY_PROBES;
      assertThat(averageMillis)
          .as("round trip through the %s proxy", profile)
          .isGreaterThanOrEqualTo(profile.meanRoundTripMillis() * LATENCY_FLOOR_SHARE);
    }
  }

  /**
   * @param count how many of what the scenario times went through, which rates are given per
   * @param unit what {@code count} counts
   * @param byStage whether each stage's own rate is meaningful, besides the end-to-end one
   */
  private void report(
      String scenario,
      LatencyProfile profile,
      int count,
      String unit,
      List<Map<Stage, StageTiming>> samples,
      boolean byStage) {
    var lines = new ArrayList<String>();
    lines.add(
        "Ingest benchmark | %s | %s (~%.1f ms mean round trip) | %d %s x %d runs (median, min-max)"
            .formatted(
                scenario, profile, profile.meanRoundTripMillis(), count, unit, samples.size()));
    var measured =
        byStage
            ? STAGES.stream().filter(samples.getFirst()::containsKey).toList()
            : List.<Stage>of();
    for (var stage : measured) {
      lines.add(
          summaryLine(
              stage.toString(),
              count,
              unit,
              "busy",
              samples.stream().map(sample -> sample.get(stage).busy()).toList()));
    }
    lines.add(
        summaryLine(
            "end-to-end",
            count,
            unit,
            "drained after",
            samples.stream()
                .map(
                    sample ->
                        sample.values().stream()
                            .map(StageTiming::drainedAfter)
                            .max(Duration::compareTo)
                            .orElseThrow())
                .toList()));
    log.info("\n{}", String.join("\n", lines));
  }

  private static String summaryLine(
      String label, int count, String unit, String measure, List<Duration> durations) {
    var sorted = durations.stream().map(IngestThroughputBenchmarkIT::seconds).sorted().toList();
    var median = sorted.get(sorted.size() / 2);
    // The spread between the fastest and slowest run, against the median: a difference between two
    // results smaller than their spread is not one the benchmark can show.
    var spread = (sorted.getLast() - sorted.getFirst()) / median * PERCENT;
    return "  %-10s %10.0f %s/s | %-13s %6.2f s (%6.2f-%6.2f, spread %3.0f%%)"
        .formatted(
            label,
            count / median,
            unit,
            measure,
            median,
            sorted.getFirst(),
            sorted.getLast(),
            spread);
  }

  private static double seconds(Duration duration) {
    return duration.toNanos() / NANOS_PER_SECOND;
  }

  private static Set<LatencyProfile> selectedProfiles() {
    var selected = System.getProperty(PROFILES_PROPERTY);
    if (selected == null || selected.isBlank()) {
      return EnumSet.allOf(LatencyProfile.class);
    }
    return Arrays.stream(selected.split(","))
        .map(String::trim)
        .map(LatencyProfile::valueOf)
        .collect(Collectors.toCollection(() -> EnumSet.noneOf(LatencyProfile.class)));
  }

  private long memberships(UUID sourceId, String groupKey) {
    return jdbc.execute(
        (Connection sql) -> {
          try (var statement =
              sql.prepareStatement(
                  "SELECT count(*) FROM geo.object_group_membership"
                      + " WHERE source = ? AND group_key = ?")) {
            statement.setObject(1, sourceId);
            statement.setString(2, groupKey);
            try (var result = statement.executeQuery()) {
              result.next();
              return result.getLong(1);
            }
          }
        });
  }

  private long memberships(List<UUID> sourceIds) {
    return countOfSources(
        "SELECT count(*) FROM geo.object_group_membership WHERE source = ANY(?)", sourceIds);
  }

  private long persistedRows(List<UUID> sourceIds) {
    return countOfSources("SELECT count(*) FROM geo.features WHERE source = ANY(?)", sourceIds);
  }

  /** Runs a count over the sources, bound as the query's one array parameter. */
  private long countOfSources(String countQuery, List<UUID> sourceIds) {
    return jdbc.execute(
        (Connection sql) -> {
          Array sources = sql.createArrayOf(UUID_ARRAY_TYPE, sourceIds.toArray());
          try (var statement = sql.prepareStatement(countQuery)) {
            statement.setArray(1, sources);
            try (var result = statement.executeQuery()) {
              result.next();
              return result.getLong(1);
            }
          }
        });
  }

  private void migrate() {
    var placeholders = new HashMap<>(FlywayGeoFeaturesPlaceholders.defaultPlaceholders());
    placeholders.put(
        FlywayGeoFeaturesPlaceholders.POSTGIS_EXTENSION_SQL_KEY, POSTGIS_EXTENSION_SQL);
    placeholders.put(FlywayGeoFeaturesPlaceholders.GEO_FEATURES_GEOM_TYPE_KEY, GEOM_TYPE);
    placeholders.put(FlywayGeoFeaturesPlaceholders.GEO_FEATURES_GEOM_INDEX_SQL_KEY, GEOM_INDEX_SQL);
    Flyway.configure()
        .dataSource(jdbc.getDataSource())
        .locations("classpath:db/migration")
        .placeholders(placeholders)
        .load()
        .migrate();
  }

  /** Seeds connections selecting the benchmark plugin's ingress mapper, as Core would. */
  private List<UUID> seedSources(int count) {
    NativeIntegrationFixture.seed(jdbc);
    var integration = new BenchmarkIntegration();
    jdbc.update(
        """
        INSERT INTO config.integration (id, name, description)
        VALUES (?, ?, ?)
        ON CONFLICT (id) DO NOTHING
        """,
        integration.id(),
        integration.name(),
        integration.description());
    jdbc.update(
        """
        INSERT INTO profiles.mapper (id, qualifier, integration_id)
        VALUES (?, 'INGRESS'::profiles.mapper_qualifier, ?)
        ON CONFLICT (id) DO NOTHING
        """,
        BenchmarkIngressMapper.ID,
        integration.id());
    jdbc.update(
        """
        INSERT INTO profiles.data_mapper
          (id, version, name, description, editable, mapper, archived)
        VALUES (?, ?, 'Benchmark', 'Benchmark ingress', false, CAST('null' AS jsonb), false)
        ON CONFLICT DO NOTHING
        """,
        BenchmarkIngressMapper.ID,
        BenchmarkIngressMapper.VERSION);
    var sourceIds = IntStream.range(0, count).mapToObj(i -> UUID.randomUUID()).toList();
    // A transport, as every connection the product creates has: the persist stage looks it up once
    // per source to decide on RTSP auto-attachment, and a source without one is looked up again on
    // every record.
    for (var sourceId : sourceIds) {
      jdbc.update(
          """
          INSERT INTO profiles.data_source
            (id, name, provider, ingress_mapper_id, connection_spec, integration_id,
             connection_schema_version)
          VALUES (?, ?, 'TCP'::profiles.transport_kind, ?, CAST('{}' AS jsonb), ?, ?)
          """,
          sourceId,
          "Benchmark " + sourceId,
          BenchmarkIngressMapper.ID,
          NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId(),
          NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion());
    }
    return sourceIds;
  }

  private void createPipelineTopics() throws ExecutionException, InterruptedException {
    admin
        .createTopics(
            List.of(RAW_TOPIC, RAW_DLT_TOPIC, MAPPED_TOPIC, VALIDATED_TOPIC).stream()
                .map(
                    topic ->
                        new NewTopic(
                            topic, BenchmarkEnvironment.TOPIC_PARTITIONS, REPLICATION_FACTOR))
                .toList())
        .all()
        .get();
  }

  private KafkaProducer<String, byte[]> connectionProducer() {
    return new KafkaProducer<>(
        Map.of(
            ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, environment.proxiedKafkaBootstrap(),
            ProducerConfig.KEY_SERIALIZER_CLASS_CONFIG, StringSerializer.class,
            ProducerConfig.VALUE_SERIALIZER_CLASS_CONFIG, ByteArraySerializer.class));
  }

  private ProcessorProcess startProcessor() throws IOException {
    var arguments =
        Map.ofEntries(
            Map.entry("server.port", "0"),
            Map.entry("opencop.db.url", environment.proxiedJdbcUrl()),
            Map.entry("opencop.db.username", BenchmarkEnvironment.DATABASE_USER),
            Map.entry("opencop.db.password", BenchmarkEnvironment.DATABASE_PASSWORD),
            Map.entry("opencop.db.driver", "org.postgresql.Driver"),
            Map.entry("redis.host", environment.proxiedRedisHost()),
            Map.entry("redis.port", String.valueOf(environment.proxiedRedisPort())),
            Map.entry("opencop.messaging-broker.provider", "local"),
            Map.entry(
                "opencop.messaging-broker.properties.bootstrap-url",
                environment.proxiedKafkaBootstrap()),
            Map.entry(
                "opencop.messaging-broker.properties.sasl-bootstrap-url",
                environment.proxiedKafkaBootstrap()),
            Map.entry(
                "opencop.messaging-broker.properties.topic-partitions",
                String.valueOf(BenchmarkEnvironment.TOPIC_PARTITIONS)),
            Map.entry("cloud.blob.container-name", "opencop-common"),
            Map.entry("cloud.blob.account-name", BLOB_ACCOUNT),
            Map.entry("cloud.blob.account-key", BLOB_KEY),
            Map.entry("cloud.blob.endpoint", BLOB_ENDPOINT));
    return ProcessorProcess.start(
        arguments, PROCESSOR_LOG, List.of(BenchmarkPlugin.install(PLUGIN_DIRECTORY)));
  }

  private DriverManagerDataSource directDataSource() {
    return new DriverManagerDataSource(
        environment.directJdbcUrl(),
        BenchmarkEnvironment.DATABASE_USER,
        BenchmarkEnvironment.DATABASE_PASSWORD);
  }

  private static byte[] utf8(String value) {
    return value.getBytes(StandardCharsets.UTF_8);
  }
}
