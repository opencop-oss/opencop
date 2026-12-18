// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.mapping.ingress;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.opencop.core.sdk.model.mapper.MappedRecord;
import com.opencop.core.sdk.model.mapper.MappingResponse;
import com.opencop.core.sdk.model.mapper.MappingWarning;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskRequest;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.TaskKind;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler.Payload;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.geojson.Feature;
import org.junit.jupiter.api.Test;

class DecodedMappingResultTest {

  private static final UUID MAPPER_ID = UUID.fromString("0f1d3e2a-a94a-4d1a-b109-b3387d424841");
  private static final String OBJECT_ID = "OBJECT-1";
  private static final String GROUP_KEY = "group-alpha";
  private static final String VIDEO_URL = "https://cam.example/stream/abc";

  /** Work a stub task handler of the test integration runs. */
  private static final TaskKind<Payload> FETCH_FILE = StubTaskHandler.kind("fetch-file");

  @Test
  void carriesNoGroupChangesUnlessTheMapperAddsThem() {
    var result = DecodedMappingResult.fromFeatures(MAPPER_ID, 1, "java", List.of(new Feature()));

    assertThat(result.reports().groupChanges()).isEmpty();
  }

  @Test
  void carriesGroupChangesAlongsideEmittedFeaturesInReportedOrder() {
    var changes =
        List.of(
            GroupChange.join(OBJECT_ID, GROUP_KEY),
            GroupChange.leave(OBJECT_ID, GROUP_KEY),
            GroupChange.retire(GROUP_KEY));

    var result =
        DecodedMappingResult.fromFeatures(MAPPER_ID, 1, "java", List.of(new Feature()))
            .withGroupChanges(changes);

    assertThat(result.reports().groupChanges()).containsExactlyElementsOf(changes);
    assertThat(result.disposition()).isEqualTo(DecodedOutputDisposition.EMITTED);
  }

  @Test
  void acceptsGroupChangesWithoutOutput() {
    var result =
        DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, "java")
            .withGroupChanges(List.of(GroupChange.join(OBJECT_ID, GROUP_KEY)));

    assertThat(result.reports().groupChanges())
        .containsExactly(GroupChange.join(OBJECT_ID, GROUP_KEY));
    assertThat(result.features()).isEmpty();
  }

  @Test
  void rejectsGroupChangesOnUnclassifiedOrInvalidOutcomes() {
    var unclassified = DecodedMappingResult.fromFeatures(MAPPER_ID, 1, "java", List.of());
    var invalid =
        DecodedMappingResult.invalidMapping(
            MAPPER_ID,
            1,
            "java",
            new MappingDiagnostic("BAD", MappingDiagnosticSeverity.ERROR, "bad", Map.of()));
    var changes = List.of(GroupChange.join(OBJECT_ID, GROUP_KEY));

    assertThatThrownBy(() -> unclassified.withGroupChanges(changes))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> invalid.withGroupChanges(changes))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void snapshotsGroupChanges() {
    var changes = new ArrayList<GroupChange>(List.of(GroupChange.join(OBJECT_ID, GROUP_KEY)));
    var result =
        DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, "java").withGroupChanges(changes);
    changes.clear();

    assertThat(result.reports().groupChanges()).hasSize(1);
  }

  /** Each report is added on its own and keeps what the mapper reported before it. */
  @Test
  void carriesTasksAlongsideGroupChanges() {
    var task = ConnectionTaskRequest.of(FETCH_FILE, new Payload("file-1", null));
    var join = GroupChange.join(OBJECT_ID, GROUP_KEY);

    var result =
        DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, "java")
            .withTasks(List.of(task))
            .withGroupChanges(List.of(join));

    assertThat(result.reports())
        .isEqualTo(new MappingReports(List.of(join), List.of(task), List.of(), List.of()));
  }

  /** An attachment report keeps the Group Changes and tasks reported before it, and theirs it. */
  @Test
  void carriesUrlAttachmentsAlongsideTheOtherReports() {
    var attachment = new UrlAttachment(OBJECT_ID, VIDEO_URL);
    var join = GroupChange.join(OBJECT_ID, GROUP_KEY);

    var result =
        DecodedMappingResult.fromFeatures(MAPPER_ID, 1, "java", List.of(new Feature()))
            .withAttachments(List.of(attachment))
            .withGroupChanges(List.of(join));

    assertThat(result.reports())
        .isEqualTo(new MappingReports(List.of(join), List.of(), List.of(attachment), List.of()));
  }

  /** A hide request keeps the reports made before it, and theirs it, and counts as a report. */
  @Test
  void carriesHideRequestsAlongsideTheOtherReports() {
    var leave = GroupChange.leave(OBJECT_ID, GROUP_KEY);

    var result =
        DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, "java")
            .withHideIfOrphaned(List.of(OBJECT_ID))
            .withGroupChanges(List.of(leave));

    assertThat(result.reports())
        .isEqualTo(new MappingReports(List.of(leave), List.of(), List.of(), List.of(OBJECT_ID)));
    assertThat(
            DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, "java")
                .withHideIfOrphaned(List.of(OBJECT_ID))
                .reports()
                .isEmpty())
        .isFalse();
  }

  /**
   * An object id is checked as a Group Change's is, when the mapper reports it, so one the host
   * cannot record fails that one message.
   */
  @Test
  void refusesAHideRequestForAnObjectIdTheHostCannotRecord() {
    var accepted = DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, "java");
    var tooLong = "x".repeat(GroupChange.MAX_IDENTIFIER_LENGTH + 1);

    for (var objectId : List.of(" ", tooLong, "OBJECT\0-1")) {
      var hidden = List.of(objectId);
      assertThatThrownBy(() -> accepted.withHideIfOrphaned(hidden))
          .isInstanceOf(IllegalArgumentException.class)
          .hasMessageStartingWith("objectId");
    }
  }

  @Test
  void rejectsHideRequestsOnUnclassifiedOutcomes() {
    var unclassified = DecodedMappingResult.fromFeatures(MAPPER_ID, 1, "java", List.of());
    var hidden = List.of(OBJECT_ID);

    assertThatThrownBy(() -> unclassified.withHideIfOrphaned(hidden))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void rejectsAttachmentsOnUnclassifiedOutcomes() {
    var unclassified = DecodedMappingResult.fromFeatures(MAPPER_ID, 1, "java", List.of());
    var attachments = List.of(new UrlAttachment(OBJECT_ID, VIDEO_URL));

    assertThatThrownBy(() -> unclassified.withAttachments(attachments))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void anAttachmentNamesItsObjectAndUrl() {
    assertThatThrownBy(() -> new UrlAttachment(" ", VIDEO_URL))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new UrlAttachment(OBJECT_ID, " "))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void rejectsTasksOnUnclassifiedOutcomes() {
    var unclassified = DecodedMappingResult.fromFeatures(MAPPER_ID, 1, "java", List.of());
    var tasks = List.of(ConnectionTaskRequest.of(FETCH_FILE, new Payload("file-1", null)));

    assertThatThrownBy(() -> unclassified.withTasks(tasks))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void snapshotsFeatureOutputAndClassifiesItsDisposition() {
    var mutable = new ArrayList<Feature>();
    var empty = DecodedMappingResult.fromFeatures(MAPPER_ID, 3, "java", mutable);
    mutable.add(new Feature());

    var emitted = DecodedMappingResult.fromFeatures(MAPPER_ID, 3, "java", mutable);

    assertThat(empty.features()).isEmpty();
    assertThat(empty.disposition()).isEqualTo(DecodedOutputDisposition.NO_OUTPUT_UNCLASSIFIED);
    assertThat(emitted.features()).hasSize(1);
    assertThat(emitted.disposition()).isEqualTo(DecodedOutputDisposition.EMITTED);
    assertThatThrownBy(() -> emitted.features().add(new Feature()))
        .isInstanceOf(UnsupportedOperationException.class);
  }

  @Test
  void preservesStructuredResponseAndSeparatesLegacyFromTotalWarnings() {
    var topLevelWarning = new MappingWarning("top", "ignored", List.of(), null);
    var nestedWarning = new MappingWarning("nested", "ignored", List.of(), 0);
    var feature = new Feature();
    var response =
        new MappingResponse(
            MAPPER_ID,
            null,
            List.of(new MappedRecord(0, List.of(feature), List.of(nestedWarning))),
            List.of(),
            List.of(topLevelWarning));

    var result = DecodedMappingResult.fromMappingResponse(MAPPER_ID, 7, "dynamic", response);

    assertThat(result.features()).containsExactly(feature);
    assertThat(result.mappingResponse()).isSameAs(response);
    assertThat(result.mapperVersion()).isEqualTo(7);
    assertThat(result.warningCount()).isEqualTo(1);
    assertThat(result.totalWarningCount()).isEqualTo(2);
  }

  @Test
  void acceptedNoOutputIsExplicitAndRejectsInconsistentStates() {
    var accepted = DecodedMappingResult.acceptedNoOutput(MAPPER_ID, 1, "COT");

    assertThat(accepted.features()).isEmpty();
    assertThat(accepted.disposition()).isEqualTo(DecodedOutputDisposition.ACCEPTED_NO_OUTPUT);
    assertThatThrownBy(
            () ->
                new DecodedMappingResult(
                    MAPPER_ID,
                    1,
                    "bad",
                    List.of(),
                    null,
                    DecodedOutputDisposition.EMITTED,
                    List.of(),
                    MappingReports.NONE))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> DecodedMappingResult.fromFeatures(MAPPER_ID, -1, "bad", List.of()))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void carriesImmutableMapperOwnedDiagnosticsWithoutRequiringADynamicMappingResponse() {
    var diagnostic =
        new MappingDiagnostic(
            "MISSING_REQUIRED_FIELD",
            MappingDiagnosticSeverity.ERROR,
            "A required input field is missing",
            java.util.Map.of("field", "position"));

    var result = DecodedMappingResult.invalidMapping(MAPPER_ID, 1, "java", diagnostic);

    assertThat(result.mappingResponse()).isNull();
    assertThat(result.diagnostics()).containsExactly(diagnostic);
    assertThatThrownBy(() -> result.diagnostics().add(diagnostic))
        .isInstanceOf(UnsupportedOperationException.class);
  }

  @Test
  void includesDiagnosticSeveritiesInOperationalCountsAndPreservesOnlyFieldOnFailure() {
    var error =
        new MappingDiagnostic(
            "INVALID_COT_MAPPING",
            MappingDiagnosticSeverity.ERROR,
            "Invalid mapping",
            java.util.Map.of("field", "detail.shape", "type", "u-d-c-c", "uid", "secret"));
    var warning =
        new MappingDiagnostic(
            "UNSUPPORTED_COT_TYPE",
            MappingDiagnosticSeverity.WARNING,
            "Unsupported type",
            java.util.Map.of("type", "a-f-G-U-C"));
    var result =
        new DecodedMappingResult(
            MAPPER_ID,
            1,
            "COT",
            List.of(),
            null,
            DecodedOutputDisposition.INVALID_MAPPING,
            List.of(error, warning),
            MappingReports.NONE);

    assertThat(result.errorCount()).isEqualTo(1);
    assertThat(result.warningCount()).isEqualTo(1);
    assertThat(result.totalWarningCount()).isEqualTo(1);
    assertThatThrownBy(result::throwIfErrorDiagnostic)
        .isInstanceOf(InvalidMappingDiagnosticException.class)
        .satisfies(
            thrown -> {
              var failure = (InvalidMappingDiagnosticException) thrown;
              assertThat(failure.diagnosticField()).isEqualTo("detail.shape");
              assertThat(failure.getMessage()).contains("field=detail.shape");
              assertThat(failure.getMessage())
                  .doesNotContain("INVALID_COT_MAPPING", "u-d-c-c", "secret");
            });
  }
}
