// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.integration.benchmark;

import eu.rekawek.toxiproxy.Proxy;
import eu.rekawek.toxiproxy.ToxiproxyClient;
import eu.rekawek.toxiproxy.model.ToxicDirection;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.Network;
import org.testcontainers.containers.ToxiproxyContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.images.builder.ImageFromDockerfile;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * Kafka, Postgres and Redis in their own containers, each reached by the processor through a
 * Toxiproxy proxy so every call pays a configurable network latency.
 *
 * <p>Tooling that is not part of the measured system (schema migration, seeding, offset polling)
 * uses the direct container ports instead, so it neither pays nor distorts the added latency.
 */
final class BenchmarkEnvironment implements AutoCloseable {

  static final String DATABASE_NAME = "opencop";
  static final String DATABASE_USER = "opencop";
  static final String DATABASE_PASSWORD = "opencop";
  static final int TOPIC_PARTITIONS = 10;

  private static final String POSTGRES_BASE_IMAGE = "postgres:17.10-bookworm";
  private static final String POSTGIS_IMAGE_NAME = "opencop-benchmark-postgis:17";
  private static final String POSTGIS_INSTALL =
      "apt-get update && apt-get install -y --no-install-recommends"
          + " postgresql-17-postgis-3 postgresql-17-postgis-3-scripts"
          + " && rm -rf /var/lib/apt/lists/*";
  private static final DockerImageName KAFKA_IMAGE = DockerImageName.parse("apache/kafka:3.9.1");
  private static final DockerImageName REDIS_IMAGE = DockerImageName.parse("redis:7.4-alpine");
  private static final DockerImageName TOXIPROXY_IMAGE =
      DockerImageName.parse("ghcr.io/shopify/toxiproxy:2.12.0");

  private static final String KAFKA_ALIAS = "kafka";
  private static final String POSTGRES_ALIAS = "postgres";
  private static final String REDIS_ALIAS = "redis";
  private static final String KAFKA_PROXIED_LISTENER = KAFKA_ALIAS + ":19092";
  private static final int POSTGRES_PORT = 5432;
  private static final int REDIS_PORT = 6379;
  private static final int KAFKA_PROXY_PORT = 8666;
  private static final int POSTGRES_PROXY_PORT = 8667;
  private static final int REDIS_PROXY_PORT = 8668;
  private static final String LATENCY_UPSTREAM = "latency-upstream";
  private static final String LATENCY_DOWNSTREAM = "latency-downstream";
  private static final String POSTGRES_READY_LOG =
      ".*database system is ready to accept connections.*";
  private static final int POSTGRES_READY_LOG_TIMES = 2;

  private final Network network = Network.newNetwork();
  private final ToxiproxyContainer toxiproxy;
  private final GenericContainer<?> postgres;
  private final GenericContainer<?> redis;
  private final KafkaContainer kafka;
  private final List<Proxy> proxies;

  private BenchmarkEnvironment() throws IOException {
    toxiproxy = new ToxiproxyContainer(TOXIPROXY_IMAGE).withNetwork(network);
    toxiproxy.start();
    var toxiproxyClient = new ToxiproxyClient(toxiproxy.getHost(), toxiproxy.getControlPort());
    proxies =
        List.of(
            toxiproxyClient.createProxy(
                KAFKA_ALIAS, listenAddress(KAFKA_PROXY_PORT), KAFKA_PROXIED_LISTENER),
            toxiproxyClient.createProxy(
                POSTGRES_ALIAS,
                listenAddress(POSTGRES_PROXY_PORT),
                POSTGRES_ALIAS + ":" + POSTGRES_PORT),
            toxiproxyClient.createProxy(
                REDIS_ALIAS, listenAddress(REDIS_PROXY_PORT), REDIS_ALIAS + ":" + REDIS_PORT));

    postgres =
        new GenericContainer<>(
                new ImageFromDockerfile(POSTGIS_IMAGE_NAME, false)
                    .withDockerfileFromBuilder(
                        builder -> builder.from(POSTGRES_BASE_IMAGE).run(POSTGIS_INSTALL).build()))
            .withNetwork(network)
            .withNetworkAliases(POSTGRES_ALIAS)
            .withEnv(
                Map.of(
                    "POSTGRES_DB", DATABASE_NAME,
                    "POSTGRES_USER", DATABASE_USER,
                    "POSTGRES_PASSWORD", DATABASE_PASSWORD))
            .withExposedPorts(POSTGRES_PORT)
            .waitingFor(Wait.forLogMessage(POSTGRES_READY_LOG, POSTGRES_READY_LOG_TIMES));
    redis =
        new GenericContainer<>(REDIS_IMAGE)
            .withNetwork(network)
            .withNetworkAliases(REDIS_ALIAS)
            .withExposedPorts(REDIS_PORT);
    kafka =
        new KafkaContainer(KAFKA_IMAGE)
            .withNetwork(network)
            .withNetworkAliases(KAFKA_ALIAS)
            .withEnv("KAFKA_NUM_PARTITIONS", String.valueOf(TOPIC_PARTITIONS))
            .withListener(KAFKA_PROXIED_LISTENER, () -> proxiedAddress(KAFKA_PROXY_PORT));
    postgres.start();
    redis.start();
    kafka.start();
  }

  static BenchmarkEnvironment start() throws IOException {
    return new BenchmarkEnvironment();
  }

  void applyLatency(LatencyProfile profile) throws IOException {
    for (var proxy : proxies) {
      for (var toxic : proxy.toxics().getAll()) {
        toxic.remove();
      }
      addLatency(proxy, LATENCY_UPSTREAM, ToxicDirection.UPSTREAM, profile);
      addLatency(proxy, LATENCY_DOWNSTREAM, ToxicDirection.DOWNSTREAM, profile);
    }
  }

  /** Bootstrap address the processor and the simulated connection use; it pays the latency. */
  String proxiedKafkaBootstrap() {
    return proxiedAddress(KAFKA_PROXY_PORT);
  }

  /** Bootstrap address for measurement tooling; it does not pay the latency. */
  String directKafkaBootstrap() {
    return kafka.getBootstrapServers();
  }

  String proxiedJdbcUrl() {
    return jdbcUrl(toxiproxy.getHost(), toxiproxy.getMappedPort(POSTGRES_PROXY_PORT));
  }

  String directJdbcUrl() {
    return jdbcUrl(postgres.getHost(), postgres.getMappedPort(POSTGRES_PORT));
  }

  String proxiedRedisHost() {
    return toxiproxy.getHost();
  }

  int proxiedRedisPort() {
    return toxiproxy.getMappedPort(REDIS_PROXY_PORT);
  }

  @Override
  public void close() {
    kafka.stop();
    redis.stop();
    postgres.stop();
    toxiproxy.stop();
    network.close();
  }

  private static void addLatency(
      Proxy proxy, String name, ToxicDirection direction, LatencyProfile profile)
      throws IOException {
    proxy
        .toxics()
        .latency(name, direction, profile.latencyMillis())
        .setJitter(profile.jitterMillis());
  }

  private String proxiedAddress(int proxyPort) {
    return toxiproxy.getHost() + ":" + toxiproxy.getMappedPort(proxyPort);
  }

  private static String listenAddress(int port) {
    return "0.0.0.0:" + port;
  }

  private static String jdbcUrl(String host, int port) {
    return "jdbc:postgresql://" + host + ":" + port + "/" + DATABASE_NAME;
  }
}
