// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.dataimport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupText;
import com.opencop.core.sdk.model.provenance.FeatureProvenance;
import com.opencop.core.sdk.model.provenance.FeatureProvenance.FeatureSourceKind;
import com.opencop.core.sdk.ports.gateway.geo.LatestFeatureReader;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import com.opencop.processor.business.model.dataimport.ImportGroupChange;
import com.opencop.processor.business.model.dataimport.ImportKey;
import com.opencop.processor.business.model.dataimport.ImportRecordWrites;
import com.opencop.processor.ports.gateway.dataimport.ImportRecordStore;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.geojson.Feature;
import org.geojson.Point;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

/** A raw batch's import steps, applied in the batch's order over a view of each import. */
class ImportBatchTest {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000a01");
  private static final UUID IMPORT = UUID.fromString("00000000-0000-4000-8000-000000000a11");
  private static final UUID INTEGRATION = UUID.fromString("00000000-0000-4000-8000-000000000a21");
  private static final ImportKey KEY = new ImportKey(SOURCE, IMPORT);
  private static final String GROUP = "group-alpha";
  private static final Instant NOW = Instant.parse("2026-11-12T10:00:00Z");
  private static final FeatureProvenance PROVENANCE =
      new FeatureProvenance(
          FeatureSourceKind.DATA_SOURCE, null, null, "ingress-1", "ingress-1", NOW, NOW);
  private static final Optional<HeldConnection> LIVE =
      Optional.of(new HeldConnection(false, INTEGRATION));
  private static final Optional<HeldConnection> ARCHIVED =
      Optional.of(new HeldConnection(true, INTEGRATION));
  private static final Point MAPPED_AT = new Point(3, 4);

  private final ImportRecordStore store = mock(ImportRecordStore.class);
  private final LatestFeatureReader latestRevisions = mock(LatestFeatureReader.class);

  /** The batch's imports as {@link #written} last wrote them. */
  private ImportBatch.WrittenImports writtenImports;

  private final ImportBatch batch =
      new ImportRecorder(store, latestRevisions, Clock.fixed(NOW, ZoneOffset.UTC)).newBatch();

  @BeforeEach
  void anImportWithNothingStored() {
    when(store.objectIds(SOURCE, IMPORT)).thenReturn(Set.of());
  }

  @Nested
  class ChangesByImport {

    @Test
    void aJoinAppliesToWhatTheImportHeldWhereItStands() {
      batch.produced(SOURCE, IMPORT, mapped("alpha"));
      var joined = batch.grouped(join());
      batch.produced(SOURCE, IMPORT, mapped("charlie"));

      assertThat(joined.changes()).containsExactly(GroupChange.join("alpha", GROUP));
      assertThat(joined.integrationId()).isEqualTo(INTEGRATION);
    }

    @Test
    void aJoinBeforeAForgetJoinsTheImportsObjects() {
      when(store.objectIds(SOURCE, IMPORT)).thenReturn(Set.of("alpha"));
      batch.produced(SOURCE, IMPORT, mapped("bravo"));

      var joined = batch.grouped(join());
      batch.forget(SOURCE, IMPORT);

      assertThat(joined.changes())
          .containsExactlyInAnyOrder(
              GroupChange.join("alpha", GROUP), GroupChange.join("bravo", GROUP));
      assertThat(written(LIVE)).containsExactly(new ImportRecordWrites(Set.of(KEY), Map.of()));
    }

    @Test
    void aJoinAfterAForgetJoinsNothing() {
      when(store.objectIds(SOURCE, IMPORT)).thenReturn(Set.of("alpha"));
      batch.forget(SOURCE, IMPORT);

      assertThat(batch.grouped(join()).changes()).isEmpty();
    }

    @Test
    void aJoinAfterAHideJoinsNothing() {
      when(store.objectIds(SOURCE, IMPORT)).thenReturn(Set.of("alpha"));
      batch.hide(SOURCE, IMPORT, PROVENANCE);

      assertThat(batch.grouped(join()).changes()).isEmpty();
    }

    @Test
    void aLeaveAppliesAsAJoinDoes() {
      when(store.objectIds(SOURCE, IMPORT)).thenReturn(Set.of("alpha"));
      batch.produced(SOURCE, IMPORT, mapped("bravo"));

      var left = batch.grouped(change(ImportGroupChange.Kind.LEAVE));
      batch.produced(SOURCE, IMPORT, mapped("charlie"));

      assertThat(left.changes())
          .containsExactlyInAnyOrder(
              GroupChange.leave("alpha", GROUP), GroupChange.leave("bravo", GROUP));
    }

    /** As the host could not record its membership, rather than failing the batch for the rest. */
    @Test
    void anObjectWhoseIdNoMembershipCanHoldIsLeftOut() {
      batch.produced(SOURCE, IMPORT, mapped("alpha", "x".repeat(ObjectGroupText.MAX_LENGTH + 1)));

      assertThat(batch.grouped(join()).changes()).containsExactly(GroupChange.join("alpha", GROUP));
    }

    @Test
    void anImportsStoredObjectsAreReadOnceInABatch() {
      when(store.objectIds(SOURCE, IMPORT)).thenReturn(Set.of("alpha"));

      batch.grouped(join());
      batch.grouped(change(ImportGroupChange.Kind.LEAVE));
      batch.hide(SOURCE, IMPORT, PROVENANCE);

      verify(store, times(1)).objectIds(SOURCE, IMPORT);
    }

    @Test
    void aBatchThatOnlyChangesGroupsWritesNothing() {
      batch.grouped(join());

      assertThat(batch.hasWrites()).isFalse();
      batch.write();
      verify(store, never()).recordWrites(any(), any());
    }
  }

  @Nested
  class Recording {

    @Test
    void everythingTheBatchProducedIsWrittenInOneGo() {
      var otherImport = UUID.randomUUID();
      batch.produced(SOURCE, IMPORT, mapped("alpha"));
      batch.produced(SOURCE, IMPORT, mapped("bravo"));
      batch.produced(SOURCE, otherImport, mapped("charlie"));

      assertThat(written(LIVE))
          .containsExactly(
              new ImportRecordWrites(
                  Set.of(),
                  Map.of(
                      KEY,
                      Set.of("alpha", "bravo"),
                      new ImportKey(SOURCE, otherImport),
                      Set.of("charlie"))));
    }

    @Test
    void producingNothingIsNoStep() {
      batch.produced(SOURCE, IMPORT, mapped());

      assertThat(batch.hasWrites()).isFalse();
    }

    @Test
    void aForgetDropsWhatTheImportProducedBeforeItAndKeepsWhatCameAfter() {
      batch.produced(SOURCE, IMPORT, mapped("alpha"));
      batch.forget(SOURCE, IMPORT);
      batch.produced(SOURCE, IMPORT, mapped("bravo"));

      assertThat(written(LIVE))
          .containsExactly(new ImportRecordWrites(Set.of(KEY), Map.of(KEY, Set.of("bravo"))));
      verify(store, never()).objectIds(any(), any());
    }

    @Test
    void aSourceNoLongerLiveRecordsAndForgetsNothing() {
      batch.produced(SOURCE, IMPORT, mapped("alpha"));
      batch.forget(SOURCE, UUID.randomUUID());

      assertThat(written(ARCHIVED)).containsExactly(new ImportRecordWrites(Set.of(), Map.of()));
    }

    @Test
    void aSourceThatIsGoneRecordsNothing() {
      batch.produced(SOURCE, IMPORT, mapped("alpha"));

      assertThat(written(Optional.empty()))
          .containsExactly(new ImportRecordWrites(Set.of(), Map.of()));
    }
  }

  @Nested
  class Hiding {

    private static final UUID STORED_EVENT =
        UUID.fromString("00000000-0000-4000-8000-000000000a31");
    private static final Point WHERE = new Point(1, 2);

    @BeforeEach
    void alphaIsStored() {
      when(store.objectIds(SOURCE, IMPORT)).thenReturn(Set.of("alpha"));
      storedAs(Set.of("alpha"), Map.of("alpha", stored(SOURCE, "alpha")));
    }

    @Test
    void aHidePublishesWhatItSawThenForgetsIt() {
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(LIVE);

      var hidden = writtenImports.hidden();
      verify(store, never()).forget(any(), any(), any());
      writtenImports.forgetHidden();

      assertThat(hidden).hasSize(1);
      assertThat(hidden.getFirst().revisions()).hasSize(1);
      assertThat(hidden.getFirst().provenance()).isEqualTo(PROVENANCE);
      verify(store).forget(SOURCE, IMPORT, Set.of("alpha"));
    }

    /** Its latest revision again, as a new event stale from the batch's instant on. */
    @Test
    void aHiddenObjectKeepsItsObjectAndPlaceUnderANewEventStaleNow() {
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(LIVE);

      var revision = writtenImports.hidden().getFirst().revisions().getFirst();

      var properties = OpenCopPropertiesParser.readFromFeature(revision);
      assertThat(properties.getObjectId()).isEqualTo("alpha");
      assertThat(properties.getSource()).isEqualTo(SOURCE);
      assertThat(properties.getId()).isNotEqualTo(STORED_EVENT);
      assertThat(properties.getTimestampz().getStale()).isEqualTo(NOW.toEpochMilli());
      assertThat(revision.getGeometry()).isEqualTo(WHERE);
    }

    /** A corrupt row must never publish one object's state under another's identity. */
    @Test
    void aStoredRevisionNamingAnotherSourceOrObjectIsNotHiddenAndTheOthersAre() {
      when(store.objectIds(SOURCE, IMPORT)).thenReturn(Set.of("alpha", "bravo", "charlie"));
      storedAs(
          Set.of("alpha", "bravo", "charlie"),
          Map.of(
              "alpha", stored(SOURCE, "alpha"),
              "bravo", stored(UUID.randomUUID(), "bravo"),
              "charlie", stored(SOURCE, "alpha")));
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(LIVE);

      assertThat(hiddenObjectIds()).containsExactly("alpha");
    }

    @Test
    void aStoredRevisionThatCannotBeReadIsNotHidden() {
      var unreadable = new Feature();
      unreadable.setProperty(
          OpenCopPropertiesParser.OPENCOP_NODE,
          Map.of("source", "not-a-uuid", "objectId", "alpha"));
      storedAs(Set.of("alpha"), Map.of("alpha", unreadable));
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(LIVE);

      assertThat(hiddenObjectIds()).isEmpty();
    }

    /**
     * With nothing of it stored yet, as when the import and its hide come in one batch, an object
     * is hidden from the revision the batch mapped of it, which is left as it was mapped.
     */
    @Test
    void anObjectTheBatchMappedAndNotStoredIsHiddenFromWhatItMapped() {
      var mappedHere = mapped("bravo");
      var bravo = mappedHere.get("bravo");
      storedAs(Set.of("alpha", "bravo"), Map.of("alpha", stored(SOURCE, "alpha")));
      batch.produced(SOURCE, IMPORT, mappedHere);
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(LIVE);

      var revisions = writtenImports.hidden().getFirst().revisions();

      assertThat(revisions).hasSize(2);
      var hiddenBravo =
          revisions.stream()
              .filter(
                  revision ->
                      "bravo"
                          .equals(OpenCopPropertiesParser.readFromFeature(revision).getObjectId()))
              .findFirst()
              .orElseThrow();
      var properties = OpenCopPropertiesParser.readFromFeature(hiddenBravo);
      assertThat(properties.getTimestampz().getStale()).isEqualTo(NOW.toEpochMilli());
      assertThat(hiddenBravo.getGeometry()).isEqualTo(MAPPED_AT);
      assertThat(OpenCopPropertiesParser.readFromFeature(bravo).getTimestampz()).isNull();
    }

    /** A revision already stored is the one a hide takes the object off the live map by. */
    @Test
    void aStoredRevisionIsHiddenRatherThanOneTheBatchMapped() {
      batch.produced(SOURCE, IMPORT, mapped("alpha"));
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(LIVE);

      var revision = writtenImports.hidden().getFirst().revisions().getFirst();

      assertThat(revision.getGeometry()).isEqualTo(WHERE);
    }

    @Test
    void anObjectWithNoStoredRevisionIsNotHidden() {
      when(store.objectIds(SOURCE, IMPORT)).thenReturn(Set.of("alpha", "bravo"));
      storedAs(Set.of("alpha", "bravo"), Map.of("alpha", stored(SOURCE, "alpha")));
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(LIVE);

      assertThat(hiddenObjectIds()).containsExactly("alpha");
    }

    /**
     * A hide is logged once the batch carrying it is published, when its objects are forgotten: a
     * batch that fails before, tried again or dead-lettered, hid nothing.
     */
    @Test
    void aHideIsLoggedHiddenOnlyOnceItsBatchIsPublished() {
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(LIVE);
      var appender = new ListAppender<ILoggingEvent>();
      appender.start();
      var logger = (Logger) LoggerFactory.getLogger(ImportBatch.class);
      logger.addAppender(appender);
      List<String> beforePublishing;
      try {
        writtenImports.hidden();
        beforePublishing = appender.list.stream().map(ILoggingEvent::getFormattedMessage).toList();
        writtenImports.forgetHidden();
      } finally {
        logger.detachAppender(appender);
        appender.stop();
      }

      assertThat(beforePublishing).noneMatch(message -> message.contains("hidden"));
      assertThat(appender.list)
          .filteredOn(event -> event.getLevel() == Level.INFO)
          .extracting(ILoggingEvent::getFormattedMessage)
          .containsExactly("Import %s of source %s hidden: 1 objects".formatted(IMPORT, SOURCE));
    }

    /** One left out for naming another object is not counted as having no stored revision. */
    @Test
    void theWarningCountsOnlyTheObjectsWithNoStoredRevision() {
      when(store.objectIds(SOURCE, IMPORT)).thenReturn(Set.of("alpha", "bravo", "charlie"));
      storedAs(
          Set.of("alpha", "bravo", "charlie"),
          Map.of("alpha", stored(SOURCE, "alpha"), "bravo", stored(SOURCE, "alpha")));
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(LIVE);
      var appender = new ListAppender<ILoggingEvent>();
      appender.start();
      var logger = (Logger) LoggerFactory.getLogger(ImportBatch.class);
      logger.addAppender(appender);
      try {
        writtenImports.hidden();
      } finally {
        logger.detachAppender(appender);
        appender.stop();
      }

      assertThat(appender.list)
          .filteredOn(event -> event.getLevel() == Level.WARN)
          .extracting(ILoggingEvent::getFormattedMessage)
          .anyMatch(message -> message.contains("1 of its 3 objects have no stored revision"))
          .anyMatch(message -> message.contains("objectId=bravo"));
    }

    /** Hiding it again would skip it again: the hide forgets every object it saw. */
    @Test
    void anObjectLeftUnhiddenIsForgottenWithTheRest() {
      when(store.objectIds(SOURCE, IMPORT)).thenReturn(Set.of("alpha", "bravo"));
      storedAs(Set.of("alpha", "bravo"), Map.of("bravo", stored(SOURCE, "alpha")));
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(LIVE);

      writtenImports.hidden();
      writtenImports.forgetHidden();

      verify(store).forget(SOURCE, IMPORT, Set.of("alpha", "bravo"));
    }

    @Test
    void whatTheImportProducesAfterAHideIsRecordedAndKept() {
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      batch.produced(SOURCE, IMPORT, mapped("charlie"));

      assertThat(written(LIVE))
          .containsExactly(new ImportRecordWrites(Set.of(), Map.of(KEY, Set.of("charlie"))));
      writtenImports.hidden();
      writtenImports.forgetHidden();

      verify(store).forget(SOURCE, IMPORT, Set.of("alpha"));
    }

    @Test
    void whatTheBatchProducedBeforeAHideIsRecordedUntilItIsPublished() {
      storedAs(Set.of("alpha", "bravo"), Map.of("alpha", stored(SOURCE, "alpha")));
      batch.produced(SOURCE, IMPORT, mapped("bravo"));
      batch.hide(SOURCE, IMPORT, PROVENANCE);

      assertThat(written(LIVE))
          .containsExactly(new ImportRecordWrites(Set.of(), Map.of(KEY, Set.of("bravo"))));
      writtenImports.hidden();
      writtenImports.forgetHidden();

      verify(store).forget(SOURCE, IMPORT, Set.of("alpha", "bravo"));
    }

    @Test
    void aSecondHideOfTheImportFindsNothingMore() {
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(LIVE);

      var hidden = writtenImports.hidden();

      assertThat(hidden).hasSize(1);
      verify(latestRevisions, times(1)).findLatest(any(), any());
    }

    @Test
    void anObjectProducedAgainAfterTheHideKeepsItsRecord() {
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      batch.produced(SOURCE, IMPORT, mapped("alpha"));
      written(LIVE);

      writtenImports.hidden();
      writtenImports.forgetHidden();

      verify(store, never()).forget(any(), any(), any());
    }

    @Test
    void aForgetAfterAHideLeavesTheStoredObjectsForTheHideToForget() {
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      batch.forget(SOURCE, IMPORT);

      assertThat(written(LIVE)).containsExactly(new ImportRecordWrites(Set.of(), Map.of()));
      writtenImports.hidden();
      writtenImports.forgetHidden();

      verify(store).forget(SOURCE, IMPORT, Set.of("alpha"));
    }

    @Test
    void aSourceNoLongerLiveHidesNothing() {
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(ARCHIVED);

      assertThat(writtenImports.hidden()).isEmpty();
      writtenImports.forgetHidden();

      verifyNoInteractions(latestRevisions);
      verify(store, never()).forget(any(), any(), any());
    }

    @Test
    void anImportWithNothingRecordedHidesNothing() {
      when(store.objectIds(SOURCE, IMPORT)).thenReturn(Set.of());
      batch.hide(SOURCE, IMPORT, PROVENANCE);
      written(LIVE);

      assertThat(writtenImports.hidden()).isEmpty();
      writtenImports.forgetHidden();

      verifyNoInteractions(latestRevisions);
      verify(store, never()).forget(any(), any(), any());
    }

    private void storedAs(Set<String> objectIds, Map<String, Feature> latest) {
      when(latestRevisions.findLatest(SOURCE, objectIds)).thenReturn(latest);
    }

    private List<String> hiddenObjectIds() {
      return writtenImports.hidden().stream()
          .flatMap(hidden -> hidden.revisions().stream())
          .map(revision -> OpenCopPropertiesParser.readFromFeature(revision).getObjectId())
          .toList();
    }

    private static Feature stored(UUID sourceId, String objectId) {
      var properties = new OpenCopProperties();
      properties.setId(STORED_EVENT);
      properties.setSource(sourceId);
      properties.setObjectId(objectId);
      return OpenCopPropertiesParser.writeToFeature(properties, WHERE);
    }
  }

  /** What a record of the import mapped: each object of the source, with its revision. */
  private static Map<String, Feature> mapped(String... objectIds) {
    var revisions = new LinkedHashMap<String, Feature>();
    for (var objectId : objectIds) {
      var properties = new OpenCopProperties();
      properties.setSource(SOURCE);
      properties.setObjectId(objectId);
      revisions.put(objectId, OpenCopPropertiesParser.writeToFeature(properties, MAPPED_AT));
    }
    return revisions;
  }

  private ImportGroupChange join() {
    return change(ImportGroupChange.Kind.JOIN);
  }

  private static ImportGroupChange change(ImportGroupChange.Kind kind) {
    return new ImportGroupChange(SOURCE, INTEGRATION, IMPORT, GROUP, kind);
  }

  /**
   * Writes the batch with each of its sources held as given, and returns what it asked to write.
   */
  private List<ImportRecordWrites> written(Optional<HeldConnection> held) {
    var written = new ArrayList<ImportRecordWrites>();
    doAnswer(
            invocation -> {
              Set<UUID> sources = invocation.getArgument(0);
              ImportRecordStore.BatchWrites writes = invocation.getArgument(1);
              var holding = new HashMap<UUID, Optional<HeldConnection>>();
              sources.forEach(source -> holding.put(source, held));
              written.add(writes.given(holding));
              return null;
            })
        .when(store)
        .recordWrites(any(), any());
    writtenImports = batch.write();
    return written;
  }
}
