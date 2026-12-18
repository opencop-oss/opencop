// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.mapping.ingress;

import static com.opencop.core.sdk.ports.gateway.mapping.ingress.MappingReports.NONE;

import com.opencop.core.sdk.model.mapper.MappingError;
import com.opencop.core.sdk.model.mapper.MappingResponse;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskRequest;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.geojson.Feature;

/**
 * Normalized decode outcome used by callers that always need features and may also need structured
 * mapping diagnostics.
 *
 * <p>Some ingress mappers only produce {@link Feature} output, while engine-backed dynamic mapper
 * execution also produces a {@link MappingResponse} with record, error, and warning details.
 *
 * <p>A mapper may also make {@link MappingReports}: report {@link GroupChange}s, through {@link
 * #withGroupChanges}, ask for {@link ConnectionTaskRequest connection tasks}, through {@link
 * #withTasks}, report {@link UrlAttachment URLs to attach}, through {@link #withAttachments}, and
 * ask to take objects off the map should they be left in no Object Group, through {@link
 * #withHideIfOrphaned}, on a result that emits features or explicitly accepts the payload without
 * output.
 */
public record DecodedMappingResult(
    UUID mapperId,
    int mapperVersion,
    String mapperName,
    List<Feature> features,
    MappingResponse mappingResponse,
    DecodedOutputDisposition disposition,
    List<MappingDiagnostic> diagnostics,
    MappingReports reports) {

  public DecodedMappingResult {
    Objects.requireNonNull(mapperId, "mapperId");
    if (mapperVersion < 0) {
      throw new IllegalArgumentException("mapperVersion must be nonnegative");
    }
    Objects.requireNonNull(mapperName, "mapperName");
    features = List.copyOf(Objects.requireNonNull(features, "features"));
    Objects.requireNonNull(disposition, "disposition");
    diagnostics = List.copyOf(Objects.requireNonNull(diagnostics, "diagnostics"));
    if (disposition == DecodedOutputDisposition.EMITTED && features.isEmpty()) {
      throw new IllegalArgumentException("emitted disposition requires features");
    }
    if (disposition != DecodedOutputDisposition.EMITTED && !features.isEmpty()) {
      throw new IllegalArgumentException("no-output disposition requires empty features");
    }
    if (disposition == DecodedOutputDisposition.ACCEPTED_NO_OUTPUT && mappingResponse != null) {
      throw new IllegalArgumentException("accepted no-output cannot carry a mapping response");
    }
    Objects.requireNonNull(reports, "reports");
    if (!reports.isEmpty() && !acceptsReports(disposition)) {
      throw new IllegalArgumentException(
          "reports require emitted output or an accepted payload without output");
    }
  }

  /** Use when an ingress mapper only returns features and has no structured mapping response. */
  public static DecodedMappingResult fromFeatures(
      UUID mapperId, int mapperVersion, String mapperName, List<? extends Feature> features) {
    List<Feature> snapshot = List.copyOf(Objects.requireNonNull(features, "features"));
    var disposition =
        snapshot.isEmpty()
            ? DecodedOutputDisposition.NO_OUTPUT_UNCLASSIFIED
            : DecodedOutputDisposition.EMITTED;
    return new DecodedMappingResult(
        mapperId, mapperVersion, mapperName, snapshot, null, disposition, List.of(), NONE);
  }

  /**
   * Use when a Java ingress mapper explicitly accepts a payload that intentionally emits no
   * features.
   */
  public static DecodedMappingResult acceptedNoOutput(
      UUID mapperId, int mapperVersion, String mapperName) {
    return new DecodedMappingResult(
        mapperId,
        mapperVersion,
        mapperName,
        List.of(),
        null,
        DecodedOutputDisposition.ACCEPTED_NO_OUTPUT,
        List.of(),
        NONE);
  }

  /**
   * Use when a Java ingress mapper accepts a payload without output and records stable diagnostics.
   */
  public static DecodedMappingResult acceptedNoOutput(
      UUID mapperId, int mapperVersion, String mapperName, List<MappingDiagnostic> diagnostics) {
    return new DecodedMappingResult(
        mapperId,
        mapperVersion,
        mapperName,
        List.of(),
        null,
        DecodedOutputDisposition.ACCEPTED_NO_OUTPUT,
        diagnostics,
        NONE);
  }

  /**
   * Use when a Java ingress mapper rejects a structurally valid message during semantic mapping.
   */
  public static DecodedMappingResult invalidMapping(
      UUID mapperId, int mapperVersion, String mapperName, MappingDiagnostic diagnostic) {
    return new DecodedMappingResult(
        mapperId,
        mapperVersion,
        mapperName,
        List.of(),
        null,
        DecodedOutputDisposition.INVALID_MAPPING,
        List.of(diagnostic),
        NONE);
  }

  /**
   * Use when decoding runs through the dynamic mapper path and returns structured record, error,
   * and warning details.
   */
  public static DecodedMappingResult fromMappingResponse(
      UUID mapperId, int mapperVersion, String mapperName, MappingResponse mappingResponse) {
    Objects.requireNonNull(mappingResponse, "mappingResponse");
    var features = new ArrayList<Feature>();
    mappingResponse.records().forEach(mappedRecord -> features.addAll(mappedRecord.output()));
    var disposition =
        features.isEmpty()
            ? DecodedOutputDisposition.NO_OUTPUT_UNCLASSIFIED
            : DecodedOutputDisposition.EMITTED;
    return new DecodedMappingResult(
        mapperId,
        mapperVersion,
        mapperName,
        features,
        mappingResponse,
        disposition,
        List.of(),
        NONE);
  }

  /**
   * This result with the mapper's Group Changes, in the order they happened. Only a result that
   * emits features or accepts the payload without output can carry them: a payload the mapper could
   * not classify or rejected changes nothing.
   */
  public DecodedMappingResult withGroupChanges(List<GroupChange> changes) {
    return new DecodedMappingResult(
        mapperId,
        mapperVersion,
        mapperName,
        features,
        mappingResponse,
        disposition,
        diagnostics,
        new MappingReports(
            changes, reports.tasks(), reports.attachments(), reports.hideIfOrphaned()));
  }

  /**
   * The same result, asking for these connection tasks for the source the message came from. The
   * host stores them, deduplicated, once the record is mapped.
   */
  public DecodedMappingResult withTasks(List<ConnectionTaskRequest> requested) {
    return new DecodedMappingResult(
        mapperId,
        mapperVersion,
        mapperName,
        features,
        mappingResponse,
        disposition,
        diagnostics,
        new MappingReports(
            reports.groupChanges(), requested, reports.attachments(), reports.hideIfOrphaned()));
  }

  /**
   * The same result, reporting these URLs to attach to the objects it maps. The host attaches each
   * to the object of the source the message came from, once, and only a URL it can attach.
   */
  public DecodedMappingResult withAttachments(List<UrlAttachment> attachments) {
    return new DecodedMappingResult(
        mapperId,
        mapperVersion,
        mapperName,
        features,
        mappingResponse,
        disposition,
        diagnostics,
        new MappingReports(
            reports.groupChanges(), reports.tasks(), attachments, reports.hideIfOrphaned()));
  }

  /**
   * The same result, asking the host to take these objects of the source the message came from off
   * the live map if they are orphaned once the host has recorded the record's batch: in no Object
   * Group of the source, a membership recorded before its group exists counting as one. The host
   * publishes each such object's latest revision again, stale from then; its history stays, and its
   * next revision shows it again. For an integration whose upstream removes an object from one of
   * several containers its groups mirror: the object goes only once no container holds it.
   *
   * <p>The host leaves an object on the map when one of the source's imports produced it, which
   * only hiding the import takes off, when a later record of its batch groups it or maps it again,
   * and when it has no revision to take off. Retiring a group never takes its objects off, orphaned
   * or not. Requests reported for a layer import or a BYOD source are not acted on. A record still
   * in flight once its source is archived or bound to another integration acts on its requests, as
   * its objects are still published.
   *
   * @param objectIds each checked as a Group Change's object id is
   */
  public DecodedMappingResult withHideIfOrphaned(List<String> objectIds) {
    return new DecodedMappingResult(
        mapperId,
        mapperVersion,
        mapperName,
        features,
        mappingResponse,
        disposition,
        diagnostics,
        new MappingReports(
            reports.groupChanges(), reports.tasks(), reports.attachments(), objectIds));
  }

  public int featureCount() {
    return features.size();
  }

  public int recordCount() {
    return mappingResponse == null ? features.size() : mappingResponse.records().size();
  }

  public int errorCount() {
    var mappingErrorCount = mappingResponse == null ? 0 : mappingResponse.errors().size();
    return mappingErrorCount + diagnosticCount(MappingDiagnosticSeverity.ERROR);
  }

  public int warningCount() {
    var mappingWarningCount = mappingResponse == null ? 0 : mappingResponse.warnings().size();
    return mappingWarningCount + diagnosticCount(MappingDiagnosticSeverity.WARNING);
  }

  public int totalWarningCount() {
    var mappingWarningCount =
        mappingResponse == null
            ? 0
            : mappingResponse.warnings().size()
                + mappingResponse.records().stream()
                    .mapToInt(mappedRecord -> mappedRecord.warnings().size())
                    .sum();
    return mappingWarningCount + diagnosticCount(MappingDiagnosticSeverity.WARNING);
  }

  public Optional<MappingError> firstError() {
    if (mappingResponse == null || mappingResponse.errors().isEmpty()) {
      return Optional.empty();
    }
    return Optional.of(mappingResponse.errors().getFirst());
  }

  /** Throws a safe failure when a Java ingress mapper has rejected a semantic mapping. */
  public void throwIfErrorDiagnostic() {
    diagnostics.stream()
        .filter(diagnostic -> diagnostic.severity() == MappingDiagnosticSeverity.ERROR)
        .findFirst()
        .ifPresent(
            diagnostic -> {
              throw new InvalidMappingDiagnosticException(diagnostic);
            });
  }

  private static boolean acceptsReports(DecodedOutputDisposition disposition) {
    return disposition == DecodedOutputDisposition.EMITTED
        || disposition == DecodedOutputDisposition.ACCEPTED_NO_OUTPUT;
  }

  private int diagnosticCount(MappingDiagnosticSeverity severity) {
    return (int)
        diagnostics.stream().filter(diagnostic -> diagnostic.severity() == severity).count();
  }
}
