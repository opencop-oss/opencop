// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.component.objectgroup;

import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.IMPORT_ID;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.OBJECT_ID;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.OPENCOP_TYPE;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.SOURCE_ID;
import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.business.model.integration.Integration;
import com.opencop.core.sdk.business.policy.event.EventPartitionKeyPolicy;
import com.opencop.core.sdk.model.cache.CacheChannel;
import com.opencop.core.sdk.model.cache.CacheEventsNotification;
import com.opencop.core.sdk.model.objectgroup.GroupChangesReported;
import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupDeleted;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupOperation;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupReactivated;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupRenamed;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.core.sdk.ports.gateway.blob.BlobClient;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.DecodedMappingResult;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.PayloadIngressMapper;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import com.opencop.core.sdk.ports.integration.mapping.IngressMappingContribution;
import com.opencop.core.sdk.technical.gateway.broker.kafka.KafkaNaming;
import com.opencop.core.sdk.technical.gateway.cache.EventGeoCacheKeyLayout;
import com.opencop.core.sdk.technical.mapper.MappingProperties;
import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.Timestampz;
import com.opencop.core.sdk.technical.model.opencop.elements.ElementTypes;
import com.opencop.core.sdk.technical.model.opencop.elements.PointElement;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import com.opencop.core.sdk.technical.model.serializer.kafka.KafkaGeoMessageSerializer;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopMessageType;
import com.opencop.core.sdk.testing.integration.connection.behavior.TestConnectionSchema.TestIntegration;
import com.opencop.processor.OpenCopProcessorApp;
import com.opencop.processor.business.model.objectgroup.ReportedGroupChanges;
import com.opencop.processor.business.usecase.objectgroup.GroupChangeRecorder;
import com.opencop.processor.component.support.AbstractProcessorKafkaDatabaseIT;
import com.opencop.processor.component.support.ProcessorComponentTestDatabaseConfig;
import com.opencop.processor.component.support.TestSourcesExcludeFilter;
import com.opencop.processor.ports.gateway.objectgroup.ObjectGroupMembershipStore;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Supplier;
import opencop.core.proto.deckgl.ElementProtos.ElementMessage;
import org.apache.kafka.clients.admin.AdminClient;
import org.apache.kafka.clients.admin.AdminClientConfig;
import org.apache.kafka.clients.admin.OffsetSpec;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.ByteArraySerializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.geojson.Feature;
import org.geojson.Point;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.filter.annotation.TypeExcludeFilters;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.test.EmbeddedKafkaBroker;
import org.springframework.kafka.test.context.EmbeddedKafka;
import org.springframework.kafka.test.utils.KafkaTestUtils;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/**
 * Object Groups through the real processor: an ingress mapper reports Group Changes, which are
 * recorded as memberships in the source's order, and the objects it maps reach the live cache, the
 * real-time notification and history without any groups. Raw records are published the way a
 * connection publishes them, and the host's deletions the way the host publishes them.
 */
@SpringBootTest(
    classes = {OpenCopProcessorApp.class, ObjectGroupPipelineIT.FixtureIntegration.class},
    webEnvironment = SpringBootTest.WebEnvironment.NONE,
    // Starts through the application's main method, so beans are named as in production.
    useMainMethod = SpringBootTest.UseMainMethod.ALWAYS,
    properties = {
      "opencop.messaging-broker.provider=local",
      "opencop.messaging-broker.properties.bootstrap-url=${spring.embedded.kafka.brokers}",
      "opencop.messaging-broker.properties.sasl-bootstrap-url=${spring.embedded.kafka.brokers}",
      "opencop.messaging-broker.properties.topic-partitions=1",
      "cloud.blob.container-name=opencop-common",
      "cloud.blob.account-name=devstoreaccount1",
      // The Azurite emulator's well-known development key, published by Microsoft: not a secret.
      "cloud.blob.account-key=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==",
      "cloud.blob.endpoint=http://127.0.0.1:10000/devstoreaccount1",
      "management.health.redis.enabled=false"
    })
@TypeExcludeFilters(TestSourcesExcludeFilter.class)
@EmbeddedKafka(partitions = 1)
@DirtiesContext
class ObjectGroupPipelineIT extends AbstractProcessorKafkaDatabaseIT {

  private static final Duration ADMIN_TIMEOUT = Duration.ofSeconds(5);

  private static final String RAW_TOPIC = KafkaNaming.RAW_TOPIC;
  private static final String MAPPED_TOPIC = "opencop.geo.mapped";
  private static final String MAPPED_DLT_TOPIC = "opencop.geo.mapped.dlt";
  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000a01");
  private static final UUID OTHER_SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000a02");
  private static final UUID MAPPER_ID = UUID.fromString("00000000-0000-4000-8000-000000000a10");
  private static final Integration INTEGRATION =
      new TestIntegration(
          UUID.fromString("00000000-0000-4000-8000-000000000a20"),
          "Object group fixture",
          "Reports Object Group changes from text commands");
  private static final int CONNECTION_SCHEMA_VERSION = 1;
  private static final String ALPHA = "group-alpha";
  private static final String BRAVO = "group-bravo";
  private static final String NOT_CREATED = "not-created-yet";
  private static final String UNHELD = "unheld";
  // Picks the group the host holds under a key, beside those it deleted.
  private static final String LIVE_GROUP_OF_KEY =
      " WHERE source = ? AND group_key = ? AND deleted_at IS NULL";
  private static final Duration TIMEOUT = Duration.ofSeconds(30);
  private static final Duration POLL_INTERVAL = Duration.ofMillis(100);
  private static final long LOCK_WAIT_MILLIS = 300;
  private static final EventGeoCacheKeyLayout LAYOUT = EventGeoCacheKeyLayout.STANDALONE;

  @Autowired private EmbeddedKafkaBroker embeddedKafka;
  @Autowired private StringRedisTemplate redis;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private ObjectGroupMembershipStore membershipStore;
  @Autowired private PlatformTransactionManager transactionManager;

  // Mocked: the real clients create their containers when the processor starts, so they need a
  // blob store. Nothing here reads a stored blob back.
  @MockitoBean private BlobClient blobClient;
  @MockitoBean private MediaStore mediaStore;

  private final List<CacheEventsNotification> notifications =
      Collections.synchronizedList(new ArrayList<>());
  private final List<ObjectGroupAnnouncement> announcements =
      Collections.synchronizedList(new ArrayList<>());
  private RedisMessageListenerContainer listenerContainer;
  private KafkaTemplate<String, byte[]> connection;

  @BeforeEach
  void setUp() {
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group_membership");
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group_observation");
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group");
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group_revision");
    // The groups the source's integration created through the host; only those are recorded gone.
    holdGroup(SOURCE, ALPHA);
    holdGroup(SOURCE, BRAVO);
    // FLUSHDB, not FLUSHALL: with save points set, as in the stock Redis image CI runs, FLUSHALL
    // also writes an RDB snapshot synchronously, which on a slow runner's disk outlasts the 5 s
    // command timeout.
    redis.execute(
        (RedisCallback<Void>)
            connection -> {
              connection.serverCommands().flushDb();
              return null;
            });
    seedSources();
    connection =
        new KafkaTemplate<>(
            new DefaultKafkaProducerFactory<>(
                KafkaTestUtils.producerProps(embeddedKafka),
                new StringSerializer(),
                new ByteArraySerializer()));
    listenerContainer = new RedisMessageListenerContainer();
    listenerContainer.setConnectionFactory(redis.getRequiredConnectionFactory());
    listenerContainer.addMessageListener(
        (message, _) ->
            notifications.add(
                objectMapper.readValue(message.getBody(), CacheEventsNotification.class)),
        new ChannelTopic(CacheChannel.REAL_TIME_EVENTS.name()));
    listenerContainer.addMessageListener(
        (message, _) ->
            announcements.add(
                objectMapper.readValue(message.getBody(), ObjectGroupAnnouncement.class)),
        new ChannelTopic(CacheChannel.OBJECT_GROUP_CHANGES.name()));
    listenerContainer.afterPropertiesSet();
    listenerContainer.start();
  }

  @AfterEach
  void tearDown() throws Exception {
    listenerContainer.stop();
    listenerContainer.destroy();
    connection.destroy();
  }

  @Test
  void joinsAndLeavesAreRecordedInTheSourcesOrder() {
    var objectId = uniqueObjectId();

    publish(SOURCE, "join " + objectId + " " + ALPHA);
    publish(SOURCE, "join " + objectId + " " + BRAVO);
    publish(SOURCE, "leave " + objectId + " " + ALPHA);

    await(() -> groupsOf(SOURCE, objectId).equals(List.of(BRAVO)), "only the later group kept");
  }

  /**
   * Each change a browser can see is announced after it committed, one revision above the source's
   * last, with the operations Postgres applied.
   */
  @Test
  void eachMapperChangeIsAnnouncedOneRevisionAboveTheLast() {
    var first = uniqueObjectId();
    var second = uniqueObjectId();

    publish(SOURCE, "join " + first + " " + ALPHA);
    awaitAnnounced(SOURCE, 1);
    publish(SOURCE, "leave " + first + " " + ALPHA);
    awaitAnnounced(SOURCE, 2);
    publish(SOURCE, "members " + ALPHA + " " + first + "," + second);
    awaitAnnounced(SOURCE, 3);
    publish(SOURCE, "retire " + ALPHA);
    awaitAnnounced(SOURCE, 4);

    var announced = announcedFor(SOURCE);
    assertThat(announced)
        .extracting(ObjectGroupAnnouncement::revision)
        .containsExactly(1L, 2L, 3L, 4L);
    assertThat(announced.get(0).operations())
        .containsExactly(new ObjectGroupOperation.Joined(first, ALPHA));
    assertThat(announced.get(1).operations())
        .containsExactly(new ObjectGroupOperation.Left(first, ALPHA));
    assertThat(announced.get(2).operations())
        .containsExactlyInAnyOrder(
            new ObjectGroupOperation.Joined(first, ALPHA),
            new ObjectGroupOperation.Joined(second, ALPHA));
    assertThat(announced.get(3).operations())
        .containsExactly(
            new ObjectGroupOperation.Emptied(ALPHA),
            new ObjectGroupOperation.Group(heldGroup(SOURCE, ALPHA, ObjectGroupState.RETIRED)));
  }

  /**
   * A membership may come before the host holds its group, as when an upstream splits its messages.
   */
  @Test
  void aMembershipIsRecordedForAGroupTheHostDoesNotHoldYet() {
    var objectId = uniqueObjectId();

    publish(SOURCE, "join " + objectId + " " + NOT_CREATED);

    await(() -> groupsOf(SOURCE, objectId).equals(List.of(NOT_CREATED)), "membership");
  }

  @Test
  void aRepeatedJoinRecordsOneMembership() {
    var objectId = uniqueObjectId();

    publish(SOURCE, "join " + objectId + " " + ALPHA);
    publish(SOURCE, "join " + objectId + " " + ALPHA);
    publish(OTHER_SOURCE, "report " + uniqueObjectId());
    await(() -> historyRowsOfSource(OTHER_SOURCE) == 1, "a later batch processed");

    assertThat(groupsOf(SOURCE, objectId)).containsExactly(ALPHA);
  }

  /** Objects carry no groups: memberships are a relation of their own. */
  @Test
  void objectsReachTheCacheTheirSubscribersAndHistoryWithoutGroups() {
    var grouped = uniqueObjectId();
    var ungrouped = uniqueObjectId();

    publish(SOURCE, "join " + grouped + " " + ALPHA);
    publish(SOURCE, "report " + grouped);
    publish(SOURCE, "report " + ungrouped);

    for (var objectId : List.of(grouped, ungrouped)) {
      await(() -> historyRows(SOURCE, objectId) == 1, "history row of " + objectId);
      assertThat(historyPayload(SOURCE, objectId)).doesNotContain("objectGroups");
      awaitNotified(SOURCE, objectId);
      assertThat(isCached(SOURCE, objectId)).isTrue();
    }
    assertThat(groupsOf(SOURCE, grouped)).containsExactly(ALPHA);
  }

  @Test
  void membershipsOfOneSourceAreInvisibleToAnother() {
    var objectId = uniqueObjectId();

    publish(SOURCE, "join " + objectId + " " + ALPHA);
    await(() -> !groupsOf(SOURCE, objectId).isEmpty(), "membership recorded");

    assertThat(groupsOf(OTHER_SOURCE, objectId)).isEmpty();
  }

  /**
   * Retiring a group ends every membership in it, whatever other groups its members are in, and
   * touches none of its objects: each keeps its own stale time, in the cache and in history.
   */
  @Test
  void retiringAGroupEndsItsMembershipsAndLeavesItsObjectsAsTheyAre() {
    var onlyAlpha = uniqueObjectId();
    var alphaAndBravo = uniqueObjectId();
    var otherSourceMember = uniqueObjectId();
    publish(OTHER_SOURCE, "join " + otherSourceMember + " " + ALPHA);
    publish(SOURCE, "join " + onlyAlpha + " " + ALPHA);
    publish(SOURCE, "join " + alphaAndBravo + " " + ALPHA);
    publish(SOURCE, "join " + alphaAndBravo + " " + BRAVO);
    publish(SOURCE, "report " + onlyAlpha);
    publish(SOURCE, "report " + alphaAndBravo);
    await(() -> historyRows(SOURCE, onlyAlpha) == 1, "history of the only member");
    await(() -> historyRows(SOURCE, alphaAndBravo) == 1, "history of the member of two groups");
    awaitNotified(SOURCE, onlyAlpha);
    awaitNotified(SOURCE, alphaAndBravo);
    notifications.clear();

    publish(SOURCE, "retire " + ALPHA);
    await(() -> isGoneUpstream(SOURCE, ALPHA), "group recorded gone");
    publish(OTHER_SOURCE, "report " + uniqueObjectId());
    await(() -> historyRowsOfSource(OTHER_SOURCE) == 1, "a later batch processed");

    assertThat(groupsOf(SOURCE, onlyAlpha)).isEmpty();
    assertThat(groupsOf(SOURCE, alphaAndBravo)).containsExactly(BRAVO);
    assertThat(groupsOf(OTHER_SOURCE, otherSourceMember)).containsExactly(ALPHA);
    assertThat(isGoneUpstream(OTHER_SOURCE, ALPHA)).isFalse();
    for (var member : List.of(onlyAlpha, alphaAndBravo)) {
      assertThat(historyRows(SOURCE, member)).isOne();
      assertThat(isHistoryStale(SOURCE, member)).isFalse();
      assertThat(isCachedStale(SOURCE, member)).isFalse();
      assertThat(wasNotified(SOURCE, member)).isFalse();
    }
  }

  /**
   * An object removed from its only group, by a record asking to hide it should that leave it
   * orphaned, leaves the live map: its latest revision again, stale now, in history and the cache,
   * and its subscribers are told.
   */
  @Test
  void anObjectRemovedFromItsOnlyGroupLeavesTheMap() {
    var objectId = uniqueObjectId();
    publish(SOURCE, "join " + objectId + " " + ALPHA);
    reportOnTheMap(SOURCE, objectId);
    notifications.clear();

    publish(SOURCE, "remove " + objectId + " " + ALPHA);

    await(() -> isHistoryStale(SOURCE, objectId), "the object's history stale");
    await(() -> isCachedStale(SOURCE, objectId), "the cached object stale");
    awaitNotified(SOURCE, objectId);
    assertThat(historyRows(SOURCE, objectId)).isEqualTo(2);
    assertThat(groupsOf(SOURCE, objectId)).isEmpty();
  }

  /** Another group of its source still holds it, so the object stays as it is. */
  @Test
  void anObjectRemovedFromOneOfItsGroupsStays() {
    var objectId = uniqueObjectId();
    publish(SOURCE, "join " + objectId + " " + ALPHA);
    publish(SOURCE, "join " + objectId + " " + BRAVO);
    reportOnTheMap(SOURCE, objectId);
    notifications.clear();

    publish(SOURCE, "remove " + objectId + " " + ALPHA);
    awaitALaterRecord();

    assertThat(groupsOf(SOURCE, objectId)).containsExactly(BRAVO);
    assertOnTheMap(SOURCE, objectId);
  }

  /** A membership recorded before its group exists still holds the object. */
  @Test
  void anObjectStillInAGroupNotCreatedYetStays() {
    var objectId = uniqueObjectId();
    publish(SOURCE, "join " + objectId + " " + NOT_CREATED);
    publish(SOURCE, "join " + objectId + " " + ALPHA);
    reportOnTheMap(SOURCE, objectId);
    notifications.clear();

    publish(SOURCE, "remove " + objectId + " " + ALPHA);
    awaitALaterRecord();

    assertThat(groupsOf(SOURCE, objectId)).containsExactly(NOT_CREATED);
    assertOnTheMap(SOURCE, objectId);
  }

  /** Ending a group never hides its objects, even beside a removal that hides its own. */
  @Test
  void aRetireHidesNothingBesideARemovalThatHides() {
    var retired = uniqueObjectId();
    var removed = uniqueObjectId();
    publish(SOURCE, "join " + retired + " " + ALPHA);
    publish(SOURCE, "join " + removed + " " + BRAVO);
    reportOnTheMap(SOURCE, retired);
    reportOnTheMap(SOURCE, removed);
    notifications.clear();

    publish(SOURCE, "retire " + ALPHA);
    publish(SOURCE, "remove " + removed + " " + BRAVO);
    await(() -> isHistoryStale(SOURCE, removed), "the removed object's history stale");
    awaitALaterRecord();

    assertThat(groupsOf(SOURCE, retired)).isEmpty();
    assertOnTheMap(SOURCE, retired);
  }

  /** A source's request to hide never reaches another source's object of the same id. */
  @Test
  void aRemovalLeavesAnotherSourcesObjectOfTheSameIdAsItIs() {
    var objectId = uniqueObjectId();
    publish(SOURCE, "join " + objectId + " " + ALPHA);
    reportOnTheMap(OTHER_SOURCE, objectId);
    notifications.clear();

    publish(SOURCE, "remove " + objectId + " " + ALPHA);
    awaitALaterRecord();

    assertThat(groupsOf(SOURCE, objectId)).isEmpty();
    assertOnTheMap(OTHER_SOURCE, objectId);
  }

  /** Only hiding its import takes what an import produced off the map. */
  @Test
  void anObjectAnImportProducedStaysWhenRemovedFromItsOnlyGroup() {
    var objectId = uniqueObjectId();
    publish(SOURCE, "join " + objectId + " " + ALPHA);
    publishImported(SOURCE, UUID.randomUUID(), "report " + objectId);
    await(() -> historyRows(SOURCE, objectId) == 1, "history of the imported object");
    awaitNotified(SOURCE, objectId);
    notifications.clear();

    publish(SOURCE, "remove " + objectId + " " + ALPHA);
    awaitALaterRecord();

    assertThat(groupsOf(SOURCE, objectId)).isEmpty();
    assertOnTheMap(SOURCE, objectId);
  }

  /**
   * A request to hide with no Group Change, as a mapper may make with no leave, takes an object in
   * no group of its source off the map: its latest revision again, stale now, in history and the
   * cache, and its subscribers are told.
   */
  @Test
  void hidingAnObjectInNoGroupTakesItOffTheMap() {
    var objectId = uniqueObjectId();
    reportOnTheMap(SOURCE, objectId);
    notifications.clear();

    publish(SOURCE, "hide " + objectId);

    await(() -> isHistoryStale(SOURCE, objectId), "the object's history stale");
    await(() -> isCachedStale(SOURCE, objectId), "the cached object stale");
    awaitNotified(SOURCE, objectId);
    assertThat(historyRows(SOURCE, objectId)).isEqualTo(2);
  }

  /** A request to hide never takes an object a group of its source holds off the map. */
  @Test
  void hidingAnObjectInAGroupChangesNothing() {
    var objectId = uniqueObjectId();
    publish(SOURCE, "join " + objectId + " " + ALPHA);
    reportOnTheMap(SOURCE, objectId);
    notifications.clear();

    publish(SOURCE, "hide " + objectId);
    awaitALaterRecord();

    assertThat(groupsOf(SOURCE, objectId)).containsExactly(ALPHA);
    assertOnTheMap(SOURCE, objectId);
  }

  /** An id its source never sent has nothing to take off the map, and what follows it is stored. */
  @Test
  void hidingAnObjectNeverSentChangesNothing() {
    var neverSent = uniqueObjectId();
    var reported = uniqueObjectId();

    publish(SOURCE, "hide " + neverSent);
    reportOnTheMap(SOURCE, reported);

    assertThat(historyRows(SOURCE, neverSent)).isZero();
    assertThat(isCached(SOURCE, neverSent)).isFalse();
  }

  /**
   * A member list joins the listed objects and ends the memberships of the others in its group,
   * which keep their other groups and their own stale time; the group itself stays.
   */
  @Test
  void aMemberListTrimsItsGroupToTheListedObjectsAndLeavesTheOthersAsTheyAre() {
    var listed = uniqueObjectId();
    var dropped = uniqueObjectId();
    var added = uniqueObjectId();
    publish(SOURCE, "join " + listed + " " + ALPHA);
    publish(SOURCE, "join " + dropped + " " + ALPHA);
    publish(SOURCE, "join " + dropped + " " + BRAVO);
    publish(SOURCE, "report " + dropped);
    await(() -> historyRows(SOURCE, dropped) == 1, "history of the dropped member");

    publish(SOURCE, "members " + ALPHA + " " + listed + "," + added);

    await(() -> groupsOf(SOURCE, added).equals(List.of(ALPHA)), "listed object joined");
    assertThat(groupsOf(SOURCE, listed)).containsExactly(ALPHA);
    assertThat(groupsOf(SOURCE, dropped)).containsExactly(BRAVO);
    assertThat(historyRows(SOURCE, dropped)).isOne();
    assertThat(isHistoryStale(SOURCE, dropped)).isFalse();
    assertThat(isGoneUpstream(SOURCE, ALPHA)).isFalse();
  }

  /**
   * A member list asking to hide what it leaves orphaned takes a member it drops that is then in no
   * group of its source off the map: its latest revision again, stale now, in history and the
   * cache, and its subscribers are told.
   */
  @Test
  void aHidingMemberListTakesADroppedMemberInNoOtherGroupOffTheMap() {
    var listed = uniqueObjectId();
    var dropped = uniqueObjectId();
    publish(SOURCE, "join " + listed + " " + ALPHA);
    publish(SOURCE, "join " + dropped + " " + ALPHA);
    reportOnTheMap(SOURCE, listed);
    reportOnTheMap(SOURCE, dropped);
    notifications.clear();

    publish(SOURCE, "members " + ALPHA + " " + listed + " hide");

    await(() -> isHistoryStale(SOURCE, dropped), "the dropped member's history stale");
    await(() -> isCachedStale(SOURCE, dropped), "the cached dropped member stale");
    awaitNotified(SOURCE, dropped);
    assertThat(historyRows(SOURCE, dropped)).isEqualTo(2);
    assertThat(groupsOf(SOURCE, dropped)).isEmpty();
    assertOnTheMap(SOURCE, listed);
  }

  /**
   * The same list as a source's action reports it, as a reconnecting connection reports a
   * container's whole content: an empty one drops every member.
   */
  @Test
  void aHidingMemberListASourcesActionReportedTakesItsOrphansOffTheMap() {
    var dropped = uniqueObjectId();
    publish(SOURCE, "join " + dropped + " " + ALPHA);
    reportOnTheMap(SOURCE, dropped);
    notifications.clear();

    publishHostRecord(
        SOURCE,
        GroupChangesReported.of(
            INTEGRATION.id(),
            List.of(GroupChange.members(ALPHA, Set.of(), GroupChange.Orphans.HIDE))),
        OpencopMessageType.GROUP_CHANGES_REPORTED);

    await(() -> isHistoryStale(SOURCE, dropped), "the dropped member's history stale");
    await(() -> isCachedStale(SOURCE, dropped), "the cached dropped member stale");
    awaitNotified(SOURCE, dropped);
    assertThat(groupsOf(SOURCE, dropped)).isEmpty();
  }

  /**
   * An extension that empties a group, hiding what that leaves orphaned, then has the host delete
   * it takes off the map the group's members no other group holds. The two records go out back to
   * back, so the processor reads them in one batch or two, whichever happens; the next test pins
   * two.
   */
  @Test
  void aGroupEmptiedToHideItsOrphansThenDeletedTakesThemOffTheMap() {
    var orphaned = uniqueObjectId();
    var grouped = uniqueObjectId();
    aGroupOfAnOrphanAndAMemberAnotherGroupHolds(orphaned, grouped);

    publishHostRecord(SOURCE, emptiedToHide(ALPHA), OpencopMessageType.GROUP_CHANGES_REPORTED);
    publishDeletion(SOURCE, ALPHA);

    assertOnlyTheOrphanLeftTheMap(orphaned, grouped);
  }

  /** A deletion read once the hiding empty list was recorded keeps its orphans off the map. */
  @Test
  void aGroupDeletedAfterItsHidingEmptyListWasRecordedKeepsItsOrphansOffTheMap() {
    var orphaned = uniqueObjectId();
    var grouped = uniqueObjectId();
    aGroupOfAnOrphanAndAMemberAnotherGroupHolds(orphaned, grouped);

    publishHostRecord(SOURCE, emptiedToHide(ALPHA), OpencopMessageType.GROUP_CHANGES_REPORTED);
    awaitNotified(SOURCE, orphaned);
    publishDeletion(SOURCE, ALPHA);

    assertOnlyTheOrphanLeftTheMap(orphaned, grouped);
  }

  /**
   * A hiding member list leaves on the map a member it drops that another group of its source
   * holds, and one an import produced, which only hiding its import takes off.
   */
  @Test
  void aHidingMemberListLeavesADroppedMemberAnotherGroupHoldsOrAnImportProduced() {
    var grouped = uniqueObjectId();
    var imported = uniqueObjectId();
    publish(SOURCE, "join " + grouped + " " + ALPHA);
    publish(SOURCE, "join " + grouped + " " + BRAVO);
    publish(SOURCE, "join " + imported + " " + ALPHA);
    reportOnTheMap(SOURCE, grouped);
    publishImported(SOURCE, UUID.randomUUID(), "report " + imported);
    await(() -> historyRows(SOURCE, imported) == 1, "history of the imported object");
    awaitNotified(SOURCE, imported);
    notifications.clear();

    publish(SOURCE, "members " + ALPHA + " hide");
    await(() -> groupsOf(SOURCE, imported).isEmpty(), "the imported object dropped");
    awaitALaterRecord();

    assertThat(groupsOf(SOURCE, grouped)).containsExactly(BRAVO);
    assertOnTheMap(SOURCE, grouped);
    assertOnTheMap(SOURCE, imported);
  }

  @Test
  void aGroupGoneUpstreamIsNeverJoinedAgain() {
    var objectId = uniqueObjectId();
    publish(SOURCE, "retire " + ALPHA);
    await(() -> isGoneUpstream(SOURCE, ALPHA), "group recorded gone");

    publish(SOURCE, "join " + objectId + " " + ALPHA);
    publish(OTHER_SOURCE, "report " + uniqueObjectId());
    await(() -> historyRowsOfSource(OTHER_SOURCE) == 1, "a later batch processed");

    assertThat(groupsOf(SOURCE, objectId)).isEmpty();
  }

  @Test
  void aKeyTheHostDoesNotHoldIsRetiredWithoutBeingRecordedGone() {
    var objectId = uniqueObjectId();
    publish(SOURCE, "join " + objectId + " " + UNHELD);
    await(() -> !groupsOf(SOURCE, objectId).isEmpty(), "membership recorded");

    publish(SOURCE, "retire " + UNHELD);

    await(() -> groupsOf(SOURCE, objectId).isEmpty(), "membership ended");
    assertThat(isGoneUpstream(SOURCE, UNHELD)).isFalse();
  }

  /** A deletion ends the memberships as a retirement does, but the group can be joined again. */
  @Test
  void aGroupTheHostDeletedEndsItsMembershipsAndLeavesItsObjectsAsTheyAre() {
    var objectId = uniqueObjectId();
    publish(SOURCE, "join " + objectId + " " + ALPHA);
    publish(SOURCE, "report " + objectId);
    await(() -> historyRows(SOURCE, objectId) == 1, "history row");
    awaitNotified(SOURCE, objectId);

    publishDeletion(SOURCE, ALPHA);

    await(() -> groupsOf(SOURCE, objectId).isEmpty(), "membership ended");
    assertThat(isGoneUpstream(SOURCE, ALPHA)).isFalse();
    assertThat(historyRows(SOURCE, objectId)).isOne();
    assertThat(isHistoryStale(SOURCE, objectId)).isFalse();
    assertThat(isCachedStale(SOURCE, objectId)).isFalse();

    var rejoining = uniqueObjectId();
    publish(SOURCE, "join " + rejoining + " " + ALPHA);
    await(() -> !groupsOf(SOURCE, rejoining).isEmpty(), "group joined again");
  }

  /**
   * A report of the group gone upstream that the source sent before the host deleted the group is
   * undone by the deletion, in the source's order, so the group can be created and joined again.
   */
  @Test
  void aDeletionAfterTheGroupWasReportedGoneLetsItBeJoinedAgain() {
    publish(SOURCE, "retire " + ALPHA);
    await(() -> isGoneUpstream(SOURCE, ALPHA), "group recorded gone");

    publishDeletion(SOURCE, ALPHA);
    await(() -> !isGoneUpstream(SOURCE, ALPHA), "what was recorded of the group forgotten");

    var objectId = uniqueObjectId();
    publish(SOURCE, "join " + objectId + " " + ALPHA);
    await(() -> !groupsOf(SOURCE, objectId).isEmpty(), "group joined again");
  }

  /**
   * A reactivated group is no longer gone upstream, so its objects join it again. Browsers see the
   * same group, with the same id, active again.
   */
  @Test
  void aReactivatedGroupIsJoinedAgain() {
    var objectId = uniqueObjectId();
    var original = heldGroup(SOURCE, ALPHA, ObjectGroupState.ACTIVE);
    publish(SOURCE, "retire " + ALPHA);
    await(() -> isGoneUpstream(SOURCE, ALPHA), "group recorded gone");

    publishReactivation(SOURCE, ALPHA);
    await(() -> !isGoneUpstream(SOURCE, ALPHA), "group no longer recorded gone");
    awaitAnnounced(SOURCE, 2);
    assertThat(announcedFor(SOURCE).get(1).operations())
        .containsExactly(new ObjectGroupOperation.Group(original));

    publish(SOURCE, "join " + objectId + " " + ALPHA);
    await(() -> !groupsOf(SOURCE, objectId).isEmpty(), "group joined again");
  }

  /**
   * A group the host creates reaches browsers with the Memberships recorded under its key before.
   */
  @Test
  void aGroupTheHostCreatesIsAnnouncedWithTheMembershipsRecordedForIt() {
    var objectId = uniqueObjectId();
    publish(SOURCE, "join " + objectId + " " + NOT_CREATED);
    await(() -> groupsOf(SOURCE, objectId).equals(List.of(NOT_CREATED)), "membership");

    publishCreation(SOURCE, NOT_CREATED);
    awaitAnnounced(SOURCE, 2);

    assertThat(announcedFor(SOURCE))
        .extracting(ObjectGroupAnnouncement::operations)
        .containsExactly(
            List.of(),
            List.of(
                new ObjectGroupOperation.Group(
                    heldGroup(SOURCE, NOT_CREATED, ObjectGroupState.ACTIVE)),
                new ObjectGroupOperation.Members(NOT_CREATED, List.of(objectId))));
  }

  /**
   * A group the host renames reaches browsers with its new name, the same group with the same id.
   */
  @Test
  void aGroupTheHostRenamesIsAnnouncedWithItsNewName() {
    publish(SOURCE, "join " + uniqueObjectId() + " " + ALPHA);
    awaitAnnounced(SOURCE, 1);
    var before = heldGroup(SOURCE, ALPHA, ObjectGroupState.ACTIVE);

    publishRename(SOURCE, ALPHA, "Alpha team");
    awaitAnnounced(SOURCE, 2);

    assertThat(announcedFor(SOURCE))
        .extracting(ObjectGroupAnnouncement::revision)
        .containsExactly(1L, 2L);
    assertThat(announcedFor(SOURCE).get(1).operations())
        .containsExactly(
            new ObjectGroupOperation.Group(
                new ObjectGroup(before.id(), ALPHA, "Alpha team", ObjectGroupState.ACTIVE, true)));
  }

  /** A group the host deletes is removed from browsers, its Memberships with it. */
  @Test
  void aGroupTheHostDeletesIsRemoved() {
    publish(SOURCE, "join " + uniqueObjectId() + " " + ALPHA);
    awaitAnnounced(SOURCE, 1);

    publishDeletion(SOURCE, ALPHA);
    awaitAnnounced(SOURCE, 2);

    assertThat(announcedFor(SOURCE).get(1).operations())
        .containsExactly(new ObjectGroupOperation.GroupRemoved(ALPHA));
  }

  /**
   * The host's records that do not carry what its create or delete did are read as having created
   * or deleted the group.
   */
  @Test
  void aRecordWithoutItsChangeIsReadAsCreatingOrDeletingTheGroup() {
    var recordWithoutChange = Map.of("groupKey", NOT_CREATED);
    holdGroup(SOURCE, NOT_CREATED);
    publishHostRecord(SOURCE, recordWithoutChange, OpencopMessageType.OBJECT_GROUP_REACTIVATED);
    awaitAnnounced(SOURCE, 1);
    var created = heldGroup(SOURCE, NOT_CREATED, ObjectGroupState.ACTIVE);

    deleteGroupAsHost(SOURCE, NOT_CREATED);
    publishHostRecord(SOURCE, recordWithoutChange, OpencopMessageType.OBJECT_GROUP_DELETED);
    awaitAnnounced(SOURCE, 2);

    assertThat(announcedFor(SOURCE))
        .extracting(ObjectGroupAnnouncement::operations)
        .containsExactly(
            List.of(
                new ObjectGroupOperation.Group(created),
                new ObjectGroupOperation.Members(NOT_CREATED, List.of())),
            List.of(new ObjectGroupOperation.GroupRemoved(NOT_CREATED)));
  }

  /**
   * A retirement the source sent before the host reactivated the group does not leave the group
   * retired, whether it is processed in the reactivation's batch or an earlier one: the
   * reactivation follows it in the source's order. Members the retirement ended stay ended.
   */
  @Test
  void aRetirementStillInFlightBeforeAReactivationDoesNotLeaveTheGroupRetired() {
    var before = uniqueObjectId();
    var after = uniqueObjectId();
    publish(SOURCE, "join " + before + " " + ALPHA);
    await(() -> !groupsOf(SOURCE, before).isEmpty(), "membership recorded");

    publish(SOURCE, "retire " + ALPHA);
    publishReactivation(SOURCE, ALPHA);
    publish(SOURCE, "join " + after + " " + ALPHA);

    await(() -> !groupsOf(SOURCE, after).isEmpty(), "group joined again");
    assertThat(isGoneUpstream(SOURCE, ALPHA)).isFalse();
    assertThat(groupsOf(SOURCE, before)).isEmpty();
  }

  @Test
  void joinsStillInFlightForAnArchivedSourceAreNotRecorded() {
    var objectId = uniqueObjectId();
    archive(SOURCE);

    publish(SOURCE, "join " + objectId + " " + ALPHA);
    publish(SOURCE, "report " + objectId);

    await(() -> historyRows(SOURCE, objectId) == 1, "history row");
    assertThat(groupsOf(SOURCE, objectId)).isEmpty();
  }

  /** The host archives a source holding its row lock, which the recording of joins waits for. */
  @Test
  void joinsRecordedWhileTheSourceIsArchivedWaitForTheArchiveAndAreNotKept() throws Exception {
    var objectId = uniqueObjectId();
    var locked = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    var transactions = new TransactionTemplate(transactionManager);
    try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
      var archiving =
          executor.submit(
              () ->
                  transactions.executeWithoutResult(
                      _ -> {
                        jdbcTemplate.queryForObject(
                            "SELECT id FROM profiles.data_source WHERE id = ? FOR UPDATE",
                            UUID.class,
                            SOURCE);
                        locked.countDown();
                        await(release);
                        archive(SOURCE);
                      }));
      assertThat(locked.await(TIMEOUT.toSeconds(), TimeUnit.SECONDS)).isTrue();
      var recording =
          executor.submit(
              () ->
                  new GroupChangeRecorder(membershipStore, announcements::add)
                      .recordBatch(
                          List.of(
                              new ReportedGroupChanges(
                                  SOURCE,
                                  INTEGRATION.id(),
                                  List.of(GroupChange.join(objectId, ALPHA))))));

      Thread.sleep(LOCK_WAIT_MILLIS);
      assertThat(recording).isNotDone();
      release.countDown();
      archiving.get(TIMEOUT.toSeconds(), TimeUnit.SECONDS);

      recording.get(TIMEOUT.toSeconds(), TimeUnit.SECONDS);
    }
    assertThat(groupsOf(SOURCE, objectId)).isEmpty();
  }

  /** One record no stage can read must not take the records polled with it to the DLT. */
  @Test
  void anUnreadableMappedRecordIsDeadLetteredAloneAndTheRecordsAroundItAreStored() {
    var before = uniqueObjectId();
    var after = uniqueObjectId();
    var deadLettersBefore = endOffset(MAPPED_DLT_TOPIC);
    var unreadable =
        new ProducerRecord<>(
            MAPPED_TOPIC, EventPartitionKeyPolicy.keyFor(SOURCE, "UNREADABLE"), bytes("{bad"));

    connection.send(mapped(SOURCE, before));
    connection.send(unreadable);
    connection.send(mapped(SOURCE, after));
    connection.flush();

    await(
        () -> historyRows(SOURCE, before) == 1 && historyRows(SOURCE, after) == 1,
        "both readable objects stored");
    await(() -> endOffset(MAPPED_DLT_TOPIC) == deadLettersBefore + 1, "one dead letter");
  }

  /**
   * What the host commits and then publishes when an integration deletes one of its connection's
   * groups.
   */
  private void publishDeletion(UUID source, String groupKey) {
    deleteGroupAsHost(source, groupKey);
    publishHostRecord(
        source,
        new ObjectGroupDeleted(groupKey, ObjectGroupDeleted.Change.DELETED),
        OpencopMessageType.OBJECT_GROUP_DELETED);
  }

  /** What the host publishes when an integration creates a retired group again. */
  private void publishReactivation(UUID source, String groupKey) {
    publishHostRecord(
        source,
        new ObjectGroupReactivated(groupKey, ObjectGroupReactivated.Change.REACTIVATED),
        OpencopMessageType.OBJECT_GROUP_REACTIVATED);
  }

  /** What the host commits and then publishes when an integration renames a group. */
  private void publishRename(UUID source, String groupKey, String name) {
    jdbcTemplate.update(
        "UPDATE geo.object_group SET name = ?" + LIVE_GROUP_OF_KEY, name, source, groupKey);
    publishHostRecord(
        source, new ObjectGroupRenamed(groupKey), OpencopMessageType.OBJECT_GROUP_RENAMED);
  }

  /** What the host commits and then publishes when an integration creates a new group. */
  private void publishCreation(UUID source, String groupKey) {
    holdGroup(source, groupKey);
    publishHostRecord(
        source,
        new ObjectGroupReactivated(groupKey, ObjectGroupReactivated.Change.CREATED),
        OpencopMessageType.OBJECT_GROUP_REACTIVATED);
  }

  /** The host keeps a deleted group as a record that every live read skips. */
  private void deleteGroupAsHost(UUID source, String groupKey) {
    jdbcTemplate.update(
        "UPDATE geo.object_group SET deleted_at = now()" + LIVE_GROUP_OF_KEY, source, groupKey);
  }

  /**
   * A record of the host's, written by the serializer and with the headers the host writes it with.
   */
  private void publishHostRecord(UUID source, Object hostRecord, OpencopMessageType type) {
    var producerRecord =
        new ProducerRecord<>(
            RAW_TOPIC,
            source.toString(),
            new KafkaGeoMessageSerializer().serialize(RAW_TOPIC, hostRecord));
    producerRecord.headers().add(SOURCE_ID.getName(), bytes(source.toString()));
    producerRecord.headers().add(OPENCOP_TYPE.getName(), bytes(type.value()));
    connection.send(producerRecord);
    connection.flush();
  }

  private boolean isHistoryStale(UUID source, String objectId) {
    return Boolean.TRUE.equals(
        jdbcTemplate.queryForObject(
            """
            SELECT coalesce(bool_or(stale_at <= now()), false) FROM (
              SELECT stale_at FROM geo.features
              WHERE source = ? AND object_id = ?
              ORDER BY created_at DESC, id DESC
              LIMIT 1
            ) latest
            """,
            Boolean.class,
            source,
            objectId));
  }

  private boolean isCachedStale(UUID source, String objectId) {
    var key = LAYOUT.sourceKeys(source).eventKey(objectId);
    byte[] payload =
        redis.execute(
            (RedisCallback<byte[]>) connection -> connection.stringCommands().get(bytes(key)));
    try {
      return payload != null
          && ElementMessage.parseFrom(payload).getStale() <= System.currentTimeMillis();
    } catch (Exception e) {
      throw new AssertionError("Cached object is not an element message", e);
    }
  }

  private void holdGroup(UUID source, String groupKey) {
    jdbcTemplate.update(
        "INSERT INTO geo.object_group (source, group_key, name, locked)"
            + " VALUES (?, ?, ?, true)",
        source,
        groupKey,
        groupKey);
  }

  private boolean isGoneUpstream(UUID source, String groupKey) {
    return jdbcTemplate.queryForObject(
            "SELECT count(*) FROM geo.object_group_observation WHERE source = ? AND group_key = ?",
            Integer.class,
            source,
            groupKey)
        == 1;
  }

  private void publish(UUID source, String command) {
    connection.send(rawRecord(source, command));
    connection.flush();
  }

  /** A record the source's integration imported, as an import of the source publishes it. */
  private void publishImported(UUID source, UUID importId, String command) {
    var producerRecord = rawRecord(source, command);
    producerRecord.headers().add(IMPORT_ID.getName(), bytes(importId.toString()));
    connection.send(producerRecord);
    connection.flush();
  }

  private static ProducerRecord<String, byte[]> rawRecord(UUID source, String command) {
    var producerRecord =
        new ProducerRecord<>(
            RAW_TOPIC, source.toString(), command.getBytes(StandardCharsets.UTF_8));
    producerRecord.headers().add(SOURCE_ID.getName(), bytes(source.toString()));
    producerRecord.headers().add(OBJECT_ID.getName(), bytes(UUID.randomUUID().toString()));
    return producerRecord;
  }

  /** An object as the raw stage publishes it to the mapped topic. */
  private static ProducerRecord<String, byte[]> mapped(UUID source, String objectId) {
    return new ProducerRecord<>(
        MAPPED_TOPIC,
        EventPartitionKeyPolicy.keyFor(source, objectId),
        new KafkaGeoMessageSerializer()
            .serialize(MAPPED_TOPIC, CommandMapper.object(source, objectId)));
  }

  /** How many records the topic's only partition holds, or none when it does not exist yet. */
  private long endOffset(String topic) {
    try (var admin =
        AdminClient.create(
            Map.of(
                AdminClientConfig.BOOTSTRAP_SERVERS_CONFIG, embeddedKafka.getBrokersAsString()))) {
      var partition = new TopicPartition(topic, 0);
      return admin
          .listOffsets(Map.of(partition, OffsetSpec.latest()))
          .partitionResult(partition)
          .get(ADMIN_TIMEOUT.toMillis(), TimeUnit.MILLISECONDS)
          .offset();
    } catch (ExecutionException e) {
      return 0;
    } catch (InterruptedException | TimeoutException e) {
      throw new IllegalStateException(e);
    }
  }

  /** Archives a source as the host does, by an administrator. */
  private void archive(UUID source) {
    var archivist = UUID.randomUUID();
    jdbcTemplate.update(
        """
        INSERT INTO opencop_user (id, idp_user_id, idp_username, idp_issuer, username)
        VALUES (?, ?, ?, 'issuer', ?)
        """,
        archivist,
        archivist.toString(),
        archivist.toString(),
        archivist.toString());
    jdbcTemplate.update(
        "UPDATE profiles.data_source SET archived_at = now(), archived_by = ? WHERE id = ?",
        archivist,
        source);
  }

  private int historyRows(UUID source, String objectId) {
    return jdbcTemplate.queryForObject(
        "SELECT count(*) FROM geo.features WHERE source = ? AND object_id = ?",
        Integer.class,
        source,
        objectId);
  }

  private int historyRowsOfSource(UUID source) {
    return jdbcTemplate.queryForObject(
        "SELECT count(*) FROM geo.features WHERE source = ?", Integer.class, source);
  }

  private List<String> groupsOf(UUID source, String objectId) {
    return jdbcTemplate.queryForList(
        """
        SELECT group_key FROM geo.object_group_membership
        WHERE source = ? AND object_id = ?
        ORDER BY group_key
        """,
        String.class,
        source,
        objectId);
  }

  private String historyPayload(UUID source, String objectId) {
    return jdbcTemplate.queryForObject(
        """
        SELECT payload::text FROM geo.features
        WHERE source = ? AND object_id = ?
        ORDER BY created_at DESC, id DESC
        LIMIT 1
        """,
        String.class,
        source,
        objectId);
  }

  private boolean isCached(UUID source, String objectId) {
    return Boolean.TRUE.equals(redis.hasKey(LAYOUT.sourceKeys(source).eventKey(objectId)));
  }

  private boolean wasNotified(UUID source, String objectId) {
    return notifications.stream()
        .anyMatch(
            notification ->
                source.equals(notification.sourceId())
                    && notification.objectIds().contains(objectId));
  }

  private List<ObjectGroupAnnouncement> announcedFor(UUID source) {
    synchronized (announcements) {
      return announcements.stream()
          .filter(announcement -> source.equals(announcement.sourceId()))
          .toList();
    }
  }

  private void awaitAnnounced(UUID source, long revision) {
    await(
        () ->
            announcedFor(source).stream()
                .anyMatch(announcement -> announcement.revision() == revision),
        "announcement of revision " + revision);
  }

  private ObjectGroup heldGroup(UUID source, String groupKey, ObjectGroupState state) {
    var id =
        jdbcTemplate.queryForObject(
            "SELECT id FROM geo.object_group" + LIVE_GROUP_OF_KEY, UUID.class, source, groupKey);
    return new ObjectGroup(id, groupKey, groupKey, state, true);
  }

  /** What a real-time subscriber sees: it is told the object changed. */
  private void awaitNotified(UUID source, String objectId) {
    await(() -> wasNotified(source, objectId), "real-time notification for " + objectId);
  }

  /** Both objects on the map in {@code ALPHA}; the second in {@code BRAVO} too. */
  private void aGroupOfAnOrphanAndAMemberAnotherGroupHolds(String orphaned, String grouped) {
    publish(SOURCE, "join " + orphaned + " " + ALPHA);
    publish(SOURCE, "join " + grouped + " " + ALPHA);
    publish(SOURCE, "join " + grouped + " " + BRAVO);
    reportOnTheMap(SOURCE, orphaned);
    reportOnTheMap(SOURCE, grouped);
    notifications.clear();
  }

  /** The group with no members, as an extension reports it, hiding what that leaves orphaned. */
  private static GroupChangesReported emptiedToHide(String groupKey) {
    return GroupChangesReported.of(
        INTEGRATION.id(),
        List.of(GroupChange.members(groupKey, Set.of(), GroupChange.Orphans.HIDE)));
  }

  /** {@code ALPHA} is gone with its memberships, its orphan off the map, the other member on it. */
  private void assertOnlyTheOrphanLeftTheMap(String orphaned, String grouped) {
    await(() -> isHistoryStale(SOURCE, orphaned), "the orphan's history stale");
    await(() -> isCachedStale(SOURCE, orphaned), "the cached orphan stale");
    awaitNotified(SOURCE, orphaned);
    awaitALaterRecord();
    assertThat(groupsOf(SOURCE, orphaned)).isEmpty();
    assertThat(groupsOf(SOURCE, grouped)).containsExactly(BRAVO);
    assertOnTheMap(SOURCE, grouped);
  }

  /** Reports an object and waits until it is in history and its subscribers were told. */
  private void reportOnTheMap(UUID source, String objectId) {
    publish(source, "report " + objectId);
    await(() -> historyRows(source, objectId) == 1, "history of " + objectId);
    awaitNotified(source, objectId);
  }

  /**
   * Waits until a record published after the others is stored and notified: with one partition,
   * every stage processed the records before it.
   */
  private void awaitALaterRecord() {
    var marker = uniqueObjectId();
    publish(OTHER_SOURCE, "report " + marker);
    await(() -> historyRows(OTHER_SOURCE, marker) == 1, "a later record stored");
    awaitNotified(OTHER_SOURCE, marker);
  }

  /** The object is as it was reported: one live revision, and nothing told its subscribers. */
  private void assertOnTheMap(UUID source, String objectId) {
    assertThat(historyRows(source, objectId)).isOne();
    assertThat(isHistoryStale(source, objectId)).isFalse();
    assertThat(isCachedStale(source, objectId)).isFalse();
    assertThat(wasNotified(source, objectId)).isFalse();
  }

  private void seedSources() {
    jdbcTemplate.update("DELETE FROM profiles.data_source");
    jdbcTemplate.update("DELETE FROM profiles.data_mapper");
    jdbcTemplate.update("DELETE FROM profiles.mapper");
    jdbcTemplate.update(
        """
        INSERT INTO config.integration (id, name, description)
        VALUES (?, ?, ?)
        ON CONFLICT (id) DO NOTHING
        """,
        INTEGRATION.id(),
        INTEGRATION.name(),
        INTEGRATION.description());
    jdbcTemplate.update(
        """
        INSERT INTO config.integration_connection_schema (integration_id, schema_version)
        VALUES (?, ?) ON CONFLICT DO NOTHING
        """,
        INTEGRATION.id(),
        CONNECTION_SCHEMA_VERSION);
    jdbcTemplate.update(
        """
        INSERT INTO profiles.mapper (id, qualifier, integration_id)
        VALUES (?, 'INGRESS'::profiles.mapper_qualifier, ?)
        """,
        MAPPER_ID,
        INTEGRATION.id());
    jdbcTemplate.update(
        """
        INSERT INTO profiles.data_mapper
          (id, version, name, description, editable, mapper, archived)
        VALUES (?, 1, 'Object group fixture', 'Fixture', false, CAST('null' AS jsonb), false)
        """,
        MAPPER_ID);
    for (var source : List.of(SOURCE, OTHER_SOURCE)) {
      jdbcTemplate.update(
          """
          INSERT INTO profiles.data_source
            (id, name, ingress_mapper_id, connection_spec, integration_id,
             connection_schema_version)
          VALUES (?, ?, ?, CAST('{}' AS jsonb), ?, ?)
          """,
          source,
          "Fixture source " + source,
          MAPPER_ID,
          INTEGRATION.id(),
          CONNECTION_SCHEMA_VERSION);
    }
  }

  private static void await(Supplier<Boolean> condition, String description) {
    var deadline = System.nanoTime() + TIMEOUT.toNanos();
    while (System.nanoTime() < deadline) {
      if (condition.get()) {
        return;
      }
      try {
        Thread.sleep(POLL_INTERVAL);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        throw new AssertionError("Interrupted waiting for " + description, e);
      }
    }
    throw new AssertionError("Timed out waiting for " + description);
  }

  private static void await(CountDownLatch latch) {
    try {
      latch.await();
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(e);
    }
  }

  private static String uniqueObjectId() {
    return "OBJ-" + UUID.randomUUID();
  }

  private static byte[] bytes(String value) {
    return value.getBytes(StandardCharsets.UTF_8);
  }

  /** An integration whose mapper turns one text command into Group Changes or an object. */
  @TestConfiguration(proxyBeanMethods = false)
  @Import(ProcessorComponentTestDatabaseConfig.class)
  static class FixtureIntegration {

    @Bean
    IngressMappingContribution objectGroupFixtureContribution() {
      return new IngressMappingContribution() {
        @Override
        public Integration integration() {
          return INTEGRATION;
        }

        @Override
        public List<PayloadIngressMapper<? extends Feature>> mappers() {
          return List.of(new CommandMapper());
        }
      };
    }
  }

  /**
   * {@code join OBJECT GROUP}, {@code leave OBJECT GROUP} and {@code retire GROUP} report a Group
   * Change; {@code remove OBJECT GROUP} reports a leave and asks to hide the object should it leave
   * it orphaned, and {@code hide OBJECT} only asks that; {@code members GROUP [OBJECT,...] [hide]}
   * lists the group's members, hiding what it leaves orphaned when it ends with {@code hide};
   * {@code report OBJECT} emits the object.
   */
  static final class CommandMapper implements PayloadIngressMapper<Feature> {

    /** The last word of a member list hiding what it leaves orphaned. */
    private static final String HIDES_ORPHANS = "hide";

    @Override
    public UUID id() {
      return MAPPER_ID;
    }

    @Override
    public String name() {
      return "OBJECT-GROUP-FIXTURE";
    }

    @Override
    public String description() {
      return "Object group fixture mapper";
    }

    @Override
    public int version() {
      return 1;
    }

    @Override
    public List<Feature> map(UUID id, MappingProperties properties, byte[] input) {
      return mapResult(id, properties, input).features();
    }

    @Override
    public DecodedMappingResult mapResult(UUID id, MappingProperties properties, byte[] input) {
      var words = new String(input, StandardCharsets.UTF_8).trim().split(" ");
      return switch (words[0]) {
        case "join" ->
            DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, name())
                .withGroupChanges(List.of(GroupChange.join(words[1], words[2])));
        case "leave" ->
            DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, name())
                .withGroupChanges(List.of(GroupChange.leave(words[1], words[2])));
        case "retire" ->
            DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, name())
                .withGroupChanges(List.of(GroupChange.retire(words[1])));
        case "remove" ->
            DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, name())
                .withGroupChanges(List.of(GroupChange.leave(words[1], words[2])))
                .withHideIfOrphaned(List.of(words[1]));
        case "hide" ->
            DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, name())
                .withHideIfOrphaned(List.of(words[1]));
        case "members" -> {
          var hiding = HIDES_ORPHANS.equals(words[words.length - 1]);
          var listed = hiding ? words.length - 1 : words.length;
          yield DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, name())
              .withGroupChanges(
                  List.of(
                      GroupChange.members(
                          words[1],
                          listed > 2 ? Set.of(words[2].split(",")) : Set.of(),
                          hiding ? GroupChange.Orphans.HIDE : GroupChange.Orphans.KEEP)));
        }
        case "report" ->
            DecodedMappingResult.fromFeatures(
                MAPPER_ID, 1, name(), List.of(object(properties.sourceId(), words[1])));
        default -> throw new IllegalArgumentException("Unknown command " + words[0]);
      };
    }

    private static Feature object(UUID source, String objectId) {
      var now = System.currentTimeMillis();
      var properties =
          new OpenCopProperties.Builder()
              .id(UUID.randomUUID())
              .version("1")
              .objectId(objectId)
              .source(source)
              .kind("track")
              .displayName(objectId)
              .timestampz(new Timestampz(now, now, now + Duration.ofMinutes(10).toMillis()))
              .element(new PointElement.Builder().type(ElementTypes.POINT).build())
              .build();
      return OpenCopPropertiesParser.writeToFeature(properties, new Point(-75.0, 45.0));
    }
  }
}
