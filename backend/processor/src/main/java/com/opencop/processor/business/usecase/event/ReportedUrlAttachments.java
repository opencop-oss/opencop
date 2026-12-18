// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.opencop.core.sdk.model.media.MediaAccess;
import com.opencop.core.sdk.model.media.MediaUrlRecord;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.model.media.StreamKind;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.UrlAttachment;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentRepository;
import com.opencop.core.sdk.ports.gateway.media.MediaUrlRepository;
import com.opencop.processor.business.model.event.ReportedUrls;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.RejectedExecutionException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Attaches the URLs an ingress mapper reports for its objects, such as the video stream a message
 * points at, as Group Changes are recorded: only while the source is live and bound to the mapper's
 * integration. An event gets one attachment per distinct URL, until it reaches the per-event
 * attachment limit.
 */
public class ReportedUrlAttachments {

  private static final Logger log = LoggerFactory.getLogger(ReportedUrlAttachments.class);

  /**
   * How many sources and integrations whose trust is kept, and for how long: an hour keeps a busy
   * feed off the database and the refusal warning rare. The write checks again.
   */
  private static final long REPORTERS_KEPT = 10_000;

  private static final Duration REPORTER_WINDOW = Duration.ofHours(1);

  /** What the rules' log names a refused report by. */
  private static final String REPORTED = "URLs";

  /**
   * Seed of the persisted attachment id; changing it re-attaches every event. It still names the
   * video URLs it was first used for, the only URLs reported before any other.
   */
  private static final String URL_ID_SEED_SUFFIX = ":event-video";

  /**
   * sourceId:integrationId → whether the source attaches what that integration's mappers report.
   */
  private final Cache<String, Boolean> reporterCache =
      Caffeine.newBuilder().maximumSize(REPORTERS_KEPT).expireAfterWrite(REPORTER_WINDOW).build();

  private final MediaUrlRepository mediaUrlRepository;
  private final EventAttachmentRepository eventAttachmentRepository;

  /**
   * Attachment id → claimed. Claimed before the asynchronous work, so the same URL reported again
   * while it runs is dropped, and kept after a failure, so a persistent fault is tried once per
   * claim window rather than on every record.
   */
  private final Cache<UUID, Boolean> claims;

  private final StreamKindResolver streamKindResolver;

  /** Makes the media rows and the event link land together or not at all. */
  private final TransactionOperations transactionOperations;

  /**
   * Whether the source attaches what its integration reports, holding it while a URL is attached as
   * every write to a connection does, and the per-event limit.
   */
  private final ReportedAttachmentRules rules;

  public ReportedUrlAttachments(
      MediaUrlRepository mediaUrlRepository,
      EventAttachmentRepository eventAttachmentRepository,
      Cache<UUID, Boolean> claims,
      StreamKindResolver streamKindResolver,
      TransactionOperations transactionOperations,
      ReportedAttachmentRules rules) {
    this.mediaUrlRepository = Objects.requireNonNull(mediaUrlRepository);
    this.eventAttachmentRepository = Objects.requireNonNull(eventAttachmentRepository);
    this.claims = Objects.requireNonNull(claims);
    this.streamKindResolver = Objects.requireNonNull(streamKindResolver);
    this.transactionOperations = Objects.requireNonNull(transactionOperations);
    this.rules = Objects.requireNonNull(rules);
  }

  /**
   * Attaches the URLs a batch's mappers reported. Call it once the batch is published, so a batch
   * tried again after failing to publish attaches nothing twice. It never throws, since failing
   * would publish the batch again: each report is attached on its own, and one that fails is logged
   * and does not stop the next.
   *
   * <p>Plain {@code http://} is never attached, as browsers block it as mixed content, nor is a URL
   * the converter would refuse (credentials, a fragment, an RTSP query, bad SRT parameters or port)
   * or an over-long one; see {@link AutoAttachableUrl}. The kind is resolved off-thread, so an
   * attachment may land shortly after this returns.
   */
  public void attachBatch(List<ReportedUrls> reports) {
    for (var report : reports) {
      for (var url : report.urls()) {
        try {
          attach(report.source(), report.integrationId(), url);
        } catch (RuntimeException e) {
          log.warn(
              "Failed to start attaching a reported URL: sourceId={}, objectId={}",
              report.source(),
              url.objectId(),
              e);
        }
      }
    }
  }

  private void attach(UUID sourceId, UUID integrationId, UrlAttachment reported) {
    var objectId = reported.objectId();
    var uri = AutoAttachableUrl.parse(reported.url().trim()).orElse(null);
    if (uri == null) {
      log.debug("Ignoring an unattachable URL: sourceId={}, objectId={}", sourceId, objectId);
      return;
    }

    // Checked before the probe, so a URL from a reporter the source does not trust is never
    // fetched.
    if (!attachesReportsOf(sourceId, integrationId)) return;

    var attachmentId = urlAttachmentId(sourceId, objectId, uri.toString());
    if (claims.asMap().putIfAbsent(attachmentId, Boolean.TRUE) != null) return;

    CompletableFuture<Optional<StreamKind>> pendingKind;
    try {
      // Checked before resolving so a URL that is already attached, or one the event has no room
      // for, never triggers a probe.
      if (eventAttachmentRepository.exists(sourceId, objectId, attachmentId)) return;
      if (atAttachmentLimit(sourceId, objectId)) return;
      pendingKind = streamKindResolver.resolve(uri);
    } catch (RejectedExecutionException e) {
      log.debug("Stream probe queue is full, retrying later: sourceId={}", sourceId);
      return;
    }
    var attaching = new Attaching(sourceId, integrationId, objectId, attachmentId, uri);
    pendingKind.whenComplete((kind, failure) -> onKind(attaching, kind, failure));
  }

  /** A reported URL being attached, once its kind is resolved. */
  private record Attaching(
      UUID sourceId, UUID integrationId, String objectId, UUID attachmentId, URI uri) {}

  /**
   * Runs once the probe answers, on the probe's thread unless the URL alone told the kind, so it
   * logs what fails: nothing reads the future it runs in.
   */
  private void onKind(Attaching attaching, Optional<StreamKind> kind, Throwable failure) {
    if (failure != null) {
      log.warn(
          "Failed to attach a reported URL: sourceId={}, objectId={}",
          attaching.sourceId(),
          attaching.objectId(),
          failure);
      return;
    }
    if (kind.isEmpty()) {
      log.debug(
          "Stream kind unknown, not attaching: sourceId={}, objectId={}",
          attaching.sourceId(),
          attaching.objectId());
      return;
    }
    try {
      saveUrlAttachment(attaching, kind.get());
    } catch (DuplicateKeyException e) {
      log.debug(
          "Reported URL already attached: sourceId={}, objectId={}",
          attaching.sourceId(),
          attaching.objectId());
    } catch (RuntimeException e) {
      log.warn(
          "Failed to attach a reported URL: sourceId={}, objectId={}",
          attaching.sourceId(),
          attaching.objectId(),
          e);
    }
  }

  /** Whether the source attaches what the integration's mappers report, as last checked. */
  private boolean attachesReportsOf(UUID sourceId, UUID integrationId) {
    if (integrationId == null) {
      log.debug("Ignoring a URL reported by a mapper of no integration: sourceId={}", sourceId);
      return false;
    }
    try {
      return Boolean.TRUE.equals(
          reporterCache.get(
              sourceId + ":" + integrationId, _ -> lookUpReporter(sourceId, integrationId)));
    } catch (RuntimeException e) {
      log.warn("Failed to check the source of an attachment report: sourceId={}", sourceId, e);
      return false;
    }
  }

  /**
   * Logged here, in the cache loader, so a refused reporter is noticed once per source per cache
   * window, not per record.
   */
  private boolean lookUpReporter(UUID sourceId, UUID integrationId) {
    var attaches =
        Boolean.TRUE.equals(
            transactionOperations.execute(_ -> rules.admits(sourceId, integrationId, REPORTED)));
    return attaches;
  }

  /** Keyed on the event and the URL, so the same URL always resolves to the same row. */
  private static UUID urlAttachmentId(UUID sourceId, String objectId, String url) {
    return UUID.nameUUIDFromBytes(
        (sourceId + ":" + objectId + URL_ID_SEED_SUFFIX + ":" + url)
            .getBytes(StandardCharsets.UTF_8));
  }

  private boolean atAttachmentLimit(UUID sourceId, String objectId) {
    return !rules.hasRoom(
        sourceId,
        objectId,
        eventAttachmentRepository.countAttachmentsByObjectId(sourceId, objectId));
  }

  private void saveUrlAttachment(Attaching attaching, StreamKind kind) {
    var saved =
        transactionOperations.execute(
            status -> {
              // The pre-probe checks are seconds old, or cached, by now; repeat them where the
              // write happens, holding the source as every write to a connection does.
              if (!rules.admits(attaching.sourceId(), attaching.integrationId(), REPORTED)) {
                return false;
              }
              if (atAttachmentLimit(attaching.sourceId(), attaching.objectId())) return false;
              mediaUrlRepository.save(
                  new MediaUrlRecord(
                      attaching.attachmentId(),
                      attaching.uri().toString(),
                      kind,
                      MediaAccess.SCOPED,
                      null,
                      null,
                      null,
                      MediaUsage.EVENT_DETAIL));
              eventAttachmentRepository.save(
                  attaching.sourceId(), attaching.objectId(), attaching.attachmentId());
              return true;
            });
    if (!Boolean.TRUE.equals(saved)) return;
    log.info(
        "Attached a reported URL: sourceId={}, objectId={}, kind={}",
        attaching.sourceId(),
        attaching.objectId(),
        kind);
  }
}
