// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import com.github.benmanes.caffeine.cache.Cache;
import com.opencop.core.sdk.model.media.MediaAccess;
import com.opencop.core.sdk.model.media.MediaUrlRecord;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.model.media.StreamKind;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentRepository;
import com.opencop.core.sdk.ports.gateway.media.MediaUrlRepository;
import com.opencop.processor.ports.gateway.db.DataSourceTransportGateway;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Attaches an RTSP source's stream to each of its events, at most once per (sourceId, objectId).
 * Uses two caches:
 *
 * <ul>
 *   <li>{@code sourceUrlCache} — keyed by sourceId; caches the RTSP URL or empty for non-RTSP
 *       sources so the DB is not queried on every persisted record from the same source.
 *   <li>{@code attachedCache} — keyed by sourceId:objectId; prevents re-attaching within a cache
 *       window once the attachment row has been written.
 * </ul>
 *
 * <p>Attaching is a best-effort side effect of persisting a record: a failure is logged and
 * swallowed, never affecting the persistence flow.
 */
public class SourceStreamAttachments {

  private static final Logger log = LoggerFactory.getLogger(SourceStreamAttachments.class);

  private final DataSourceTransportGateway transportGateway;
  private final MediaUrlRepository mediaUrlRepository;
  private final EventAttachmentRepository eventAttachmentRepository;

  /** sourceId → Optional&lt;rtspUrl&gt;. Empty means the source is not RTSP. */
  private final Cache<String, Optional<String>> sourceUrlCache;

  /** sourceId:objectId → Boolean. Present means this event has already been attached. */
  private final Cache<String, Boolean> attachedCache;

  public SourceStreamAttachments(
      DataSourceTransportGateway transportGateway,
      MediaUrlRepository mediaUrlRepository,
      EventAttachmentRepository eventAttachmentRepository,
      Cache<String, Optional<String>> sourceUrlCache,
      Cache<String, Boolean> attachedCache) {
    this.transportGateway = Objects.requireNonNull(transportGateway);
    this.mediaUrlRepository = Objects.requireNonNull(mediaUrlRepository);
    this.eventAttachmentRepository = Objects.requireNonNull(eventAttachmentRepository);
    this.sourceUrlCache = Objects.requireNonNull(sourceUrlCache);
    this.attachedCache = Objects.requireNonNull(attachedCache);
  }

  /** Attaches the source's stream to the persisted event, if the source is RTSP; never throws. */
  public void attachFromRecord(UUID sourceId, String objectId) {
    try {
      var sourceCacheKey = sourceId.toString();
      var urlOpt = sourceUrlCache.get(sourceCacheKey, _ -> transportGateway.getRtspUrl(sourceId));
      if (urlOpt.isEmpty()) return;

      var objectCacheKey = sourceCacheKey + ":" + objectId;
      if (attachedCache.getIfPresent(objectCacheKey) != null) return;

      final String url = urlOpt.get();
      var attachmentId = deterministicId(sourceId, objectId, url);
      if (!eventAttachmentRepository.exists(sourceId, objectId, attachmentId)) {
        mediaUrlRepository.save(
            new MediaUrlRecord(
                attachmentId,
                url,
                StreamKind.RTSP,
                MediaAccess.SCOPED,
                null,
                null,
                null,
                MediaUsage.EVENT_DETAIL));
        eventAttachmentRepository.save(sourceId, objectId, attachmentId);
        log.info("Auto-attached URL to event: sourceId={}, objectId={}", sourceId, objectId);
      }
      attachedCache.put(objectCacheKey, Boolean.TRUE);
    } catch (Exception e) {
      log.warn(
          "Failed to auto-attach URL for sourceId={}, objectId={}: {}",
          sourceId,
          objectId,
          e.toString());
    }
  }

  private static UUID deterministicId(UUID sourceId, String objectId, String url) {
    return UUID.nameUUIDFromBytes(
        (sourceId + ":" + objectId + ":" + url).getBytes(StandardCharsets.UTF_8));
  }
}
