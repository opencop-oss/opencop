// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import com.opencop.core.sdk.business.policy.media.ContentMediaIdPolicy;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentAssociation;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentRepository;
import com.opencop.core.sdk.ports.gateway.media.KeptMediaFiles;
import com.opencop.core.sdk.ports.integration.connection.media.MediaAttachment;
import com.opencop.processor.business.model.event.ReportedFiles;
import com.opencop.processor.business.policy.event.StorableObjectIdPolicy;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Links the files a source keeps to its objects, as a capability of its integration attached them,
 * as Group Changes are recorded: only while the source is live and bound to that integration. A
 * report names each file by its content, which names the file its own source keeps, so a source can
 * never link another's. An object gets each file once, until it reaches the per-event attachment
 * limit. A file attached to an id no object can have, one no table can hold, is not linked, rather
 * than failing the batch it is linked in.
 */
public class ReportedFileAttachments {

  private static final Logger log = LoggerFactory.getLogger(ReportedFileAttachments.class);

  /** What the rules' log names a refused report by. */
  private static final String REPORTED = "files";

  private final ReportedAttachmentRules rules;
  private final KeptMediaFiles keptFiles;
  private final EventAttachmentRepository links;

  public ReportedFileAttachments(
      ReportedAttachmentRules rules, KeptMediaFiles keptFiles, EventAttachmentRepository links) {
    this.rules = Objects.requireNonNull(rules, "rules");
    this.keptFiles = Objects.requireNonNull(keptFiles, "keptFiles");
    this.links = Objects.requireNonNull(links, "links");
  }

  /**
   * Links the files a batch's records attached, in their order. Call it in the batch's transaction,
   * which holds each source until it ends: linking a file an object has already changes nothing, so
   * a batch tried again links nothing twice.
   */
  public void linkBatch(List<ReportedFiles> reports) {
    for (var report : reports) {
      if (rules.admits(report.source(), report.integrationId(), REPORTED)) {
        link(report.source(), report.attachments());
      }
    }
  }

  /**
   * Links the files in a few statements whatever their number: the links the objects have already
   * are read at once, each file is judged against them in the report's order, and the new links are
   * written together.
   */
  private void link(UUID sourceId, List<MediaAttachment> attachments) {
    var mediaIds =
        attachments.stream()
            .map(attachment -> ContentMediaIdPolicy.sourceFileId(sourceId, attachment.sha256()))
            .toList();
    var kept = keptFiles.keptAmong(mediaIds);
    var linked = linkedAlready(sourceId, attachments);
    var toLink = new ArrayList<EventAttachmentAssociation>();
    for (var index = 0; index < attachments.size(); index++) {
      var objectId = attachments.get(index).objectId();
      var mediaId = mediaIds.get(index);
      var unstorable = StorableObjectIdPolicy.violation(objectId);
      if (unstorable.isPresent()) {
        log.warn(
            "Ignoring a file attached to an object of source {}: its objectId {}",
            sourceId,
            unstorable.get());
      } else if (!kept.contains(mediaId)) {
        log.warn(
            "Ignoring a file attached to object {} of source {}: the source keeps no such file",
            objectId,
            sourceId);
      } else {
        var objectLinks = linked.computeIfAbsent(objectId, _ -> new HashSet<>());
        if (!objectLinks.contains(mediaId)
            && rules.hasRoom(sourceId, objectId, objectLinks.size())) {
          objectLinks.add(mediaId);
          toLink.add(new EventAttachmentAssociation(sourceId, objectId, mediaId));
        }
      }
    }
    links.saveAll(toLink);
  }

  /** What each object the report names, and could hold, has linked already, to add to. */
  private Map<String, Set<UUID>> linkedAlready(UUID sourceId, List<MediaAttachment> attachments) {
    var objectIds =
        attachments.stream()
            .map(MediaAttachment::objectId)
            .filter(objectId -> StorableObjectIdPolicy.violation(objectId).isEmpty())
            .distinct()
            .toList();
    var linked = new HashMap<String, Set<UUID>>();
    links
        .attachmentIdsByObjectId(sourceId, objectIds)
        .forEach((objectId, attachmentIds) -> linked.put(objectId, new HashSet<>(attachmentIds)));
    return linked;
  }
}
