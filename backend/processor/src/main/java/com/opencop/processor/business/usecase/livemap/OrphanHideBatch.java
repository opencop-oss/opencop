// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.livemap;

import com.opencop.core.sdk.model.provenance.FeatureProvenance;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.processor.business.factory.livemap.HidingRevisionsFactory;
import com.opencop.processor.business.model.livemap.HiddenOrphans;
import com.opencop.processor.business.model.livemap.HideRequest;
import com.opencop.processor.business.model.livemap.OrphanedObjects;
import com.opencop.processor.business.model.objectgroup.MembershipChange;
import com.opencop.processor.business.policy.event.MappedObjectsPolicy;
import com.opencop.processor.ports.gateway.livemap.OrphanedObjectReader;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.geojson.Feature;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * What one raw batch maps and asks to hide should its objects be orphaned, fed in the batch's
 * order. A record asks to hide objects it names, or, through a member list asking to hide what it
 * leaves orphaned, the objects whose memberships the list ends: {@link MemberListEndings} tells
 * which, as the batch reports them and as recording it reports those held before it.
 *
 * <p>Once the batch's memberships and imports are committed, {@link #hidden} takes off the map
 * those of the objects asked that the batch left in no Object Group of their source and produced by
 * no import of it, as an import's objects only leave with the import. It reads them in one read,
 * however many of the batch's records asked, and none when none did: whether an object is orphaned
 * is read as the whole batch left it, so a group the batch joins it to after its request keeps it.
 * An object the batch mapped again after its request stays too, without being read: that revision
 * is its state now. An object asked more than once, as by the lists of two groups it left, is taken
 * off once, by the first request still asking it.
 */
public final class OrphanHideBatch {

  private static final Logger log = LoggerFactory.getLogger(OrphanHideBatch.class);

  private final OrphanedObjectReader orphans;
  private final Clock clock;

  /** What the batch's records mapped, in its order, read only once a request needs it. */
  private final List<Mapped> mapped = new ArrayList<>();

  /** What the batch's records asked to hide, in its order. */
  private final List<HideRequest> requests = new ArrayList<>();

  /** Which memberships the batch's member lists ended, as its records reported Group Changes. */
  private final MemberListEndings listEndings = new MemberListEndings();

  /**
   * Where the last record that mapped, asked to hide or reported Group Changes stands in the batch.
   */
  private int sequence;

  OrphanHideBatch(OrphanedObjectReader orphans, Clock clock) {
    this.orphans = orphans;
    this.clock = clock;
  }

  /** A record of the source mapped these revisions. */
  public void mapped(UUID sourceId, List<Feature> revisions) {
    if (!revisions.isEmpty()) {
      mapped.add(new Mapped(sourceId, List.copyOf(revisions), ++sequence));
    }
  }

  /**
   * A record of the source asked to hide these objects should the batch leave them orphaned.
   *
   * @param provenance the record's, which the revisions taking them off carry
   */
  public void requested(UUID sourceId, List<String> objectIds, FeatureProvenance provenance) {
    if (!objectIds.isEmpty()) {
      requests.add(
          new HideRequest(sourceId, new LinkedHashSet<>(objectIds), provenance, ++sequence));
    }
  }

  /**
   * A record of the source reported these Group Changes: those of its member lists that ask to hide
   * what they leave orphaned ask it, where the record stands, of the objects whose memberships they
   * end.
   *
   * @param provenance the record's, which the revisions taking them off carry
   */
  public void listed(UUID sourceId, List<GroupChange> changes, FeatureProvenance provenance) {
    if (!changes.isEmpty()) {
      listEndings
          .reported(sourceId, changes, new MemberListEndings.ListedAt(provenance, ++sequence))
          .ifPresent(requests::add);
    }
  }

  /**
   * The revisions taking off the live map the objects asked that the batch left orphaned, by
   * request, to publish after what the batch mapped: each from its latest stored revision or, with
   * none stored yet, from the last one the batch mapped of it. One with neither has nothing to take
   * off, as when its source never sent it, and stays. So does one an earlier batch mapped that
   * persisting has not stored yet, whose revision then stays on the map until its own stale time.
   * Called once the batch's memberships and imports are committed.
   *
   * @param leftOutToHide the memberships recording the batch ended in the groups whose first ending
   *     was a member list asking to hide what it leaves orphaned
   */
  public List<HiddenOrphans> hidden(List<MembershipChange> leftOutToHide) {
    var allRequests = new ArrayList<>(requests);
    allRequests.addAll(listEndings.endedByFirstLists(leftOutToHide));
    if (allRequests.isEmpty()) {
      return List.of();
    }
    allRequests.sort(Comparator.comparingInt(HideRequest::sequence));
    var lastMapped = lastMapped(sourcesOf(allRequests));
    var counts = new Counts();
    var candidates = candidates(allRequests, lastMapped, counts);
    var asked = askedBySource(candidates);
    var orphaned = asked.isEmpty() ? Map.<UUID, OrphanedObjects>of() : orphans.orphaned(asked);
    var hidden = build(candidates, orphaned, revisionsOf(lastMapped), counts);
    log.debug(
        "Hiding {} of the {} objects the batch asked to hide; left: {} mapped again after the"
            + " request, {} asked again, {} in a group or produced by an import, {} with no"
            + " revision",
        counts.hiding,
        counts.requested,
        counts.mappedAgain,
        counts.askedAgain,
        counts.notOrphaned,
        counts.withoutRevision);
    logHiddenBySource(hidden);
    return hidden;
  }

  /**
   * One line per source the batch takes objects off the map of, so an operator can tell when and
   * where a removal acted: what asks to hide can come from any TAK client, unchecked. Object ids
   * are left to the debug level and to the revisions' history.
   */
  private static void logHiddenBySource(List<HiddenOrphans> hidden) {
    var bySource = new LinkedHashMap<UUID, Integer>();
    for (var orphans : hidden) {
      bySource.merge(orphans.sourceId(), orphans.revisions().size(), Integer::sum);
    }
    bySource.forEach(
        (sourceId, count) ->
            log.info("Taking {} orphaned objects of source {} off the live map", count, sourceId));
  }

  /**
   * The requests, in the batch's order, each with only the objects still to read: not mapped again
   * after it, and not asked by an earlier request of the same source.
   */
  private static List<HideRequest> candidates(
      List<HideRequest> requests, Map<UUID, Map<String, LastMapped>> lastMapped, Counts counts) {
    var candidates = new ArrayList<HideRequest>();
    var asked = new HashMap<UUID, Set<String>>();
    for (var request : requests) {
      counts.requested += request.objectIds().size();
      var ofSource = lastMapped.getOrDefault(request.sourceId(), Map.of());
      var askedOfSource = asked.computeIfAbsent(request.sourceId(), _ -> new HashSet<>());
      var stillAsked = new ArrayList<String>();
      for (var objectId : request.objectIds()) {
        if (isMappedAfter(ofSource.get(objectId), request)) {
          counts.mappedAgain++;
        } else if (!askedOfSource.add(objectId)) {
          counts.askedAgain++;
        } else {
          stillAsked.add(objectId);
        }
      }
      if (!stillAsked.isEmpty()) {
        candidates.add(request.only(stillAsked));
      }
    }
    return candidates;
  }

  /** The objects the candidates ask, by source, as the orphan read takes them. */
  private static Map<UUID, Set<String>> askedBySource(List<HideRequest> candidates) {
    var asked = new LinkedHashMap<UUID, Set<String>>();
    candidates.forEach(
        request ->
            asked
                .computeIfAbsent(request.sourceId(), _ -> new LinkedHashSet<>())
                .addAll(request.objectIds()));
    return asked;
  }

  /**
   * The revisions taking off the map the candidates' objects the read found orphaned, by request,
   * each built from its latest stored revision or the last one the batch mapped.
   */
  private List<HiddenOrphans> build(
      List<HideRequest> candidates,
      Map<UUID, OrphanedObjects> orphaned,
      Map<UUID, Map<String, Feature>> mappedHere,
      Counts counts) {
    var at = clock.instant();
    var hidden = new ArrayList<HiddenOrphans>();
    for (var request : candidates) {
      var ofSource = orphaned.get(request.sourceId());
      var toHide =
          ofSource == null
              ? List.<String>of()
              : request.objectIds().stream().filter(ofSource.objectIds()::contains).toList();
      counts.notOrphaned += request.objectIds().size() - toHide.size();
      if (toHide.isEmpty()) {
        continue;
      }
      var built =
          HidingRevisionsFactory.hide(
              request.sourceId(),
              toHide,
              ofSource.stored(),
              mappedHere.getOrDefault(request.sourceId(), Map.of()),
              UUID::randomUUID,
              at);
      for (var objectId : built.unreadable()) {
        log.warn(
            "Stored revision names another object or cannot be read, not hidden: source={}"
                + " objectId={}",
            request.sourceId(),
            objectId);
      }
      // An orphan with nothing to take off is one its source never sent, which is normal for a
      // forced delete, or one an earlier batch mapped and persisting has not stored yet, which then
      // stays on the map until its own stale time: told apart by neither, so logged, not warned.
      for (var objectId : built.withoutRevision()) {
        log.info(
            "Orphan not hidden, no revision stored nor mapped in this batch to take off the map:"
                + " source={} objectId={}",
            request.sourceId(),
            objectId);
      }
      counts.withoutRevision += built.withoutRevision().size();
      if (!built.revisions().isEmpty()) {
        counts.hiding += built.revisions().size();
        hidden.add(new HiddenOrphans(request.sourceId(), request.provenance(), built.revisions()));
      }
    }
    return hidden;
  }

  private static Set<UUID> sourcesOf(List<HideRequest> requests) {
    var sources = new HashSet<UUID>();
    requests.forEach(request -> sources.add(request.sourceId()));
    return sources;
  }

  /** The last revision the batch mapped of each object of the sources, and where, by source. */
  private Map<UUID, Map<String, LastMapped>> lastMapped(Set<UUID> sources) {
    var lastMapped = new HashMap<UUID, Map<String, LastMapped>>();
    for (var byRecord : mapped) {
      if (!sources.contains(byRecord.sourceId())) {
        continue;
      }
      var ofSource = lastMapped.computeIfAbsent(byRecord.sourceId(), _ -> new HashMap<>());
      MappedObjectsPolicy.lastRevisions(byRecord.sourceId(), byRecord.revisions())
          .forEach(
              (objectId, revision) ->
                  ofSource.put(objectId, new LastMapped(revision, byRecord.sequence())));
    }
    return lastMapped;
  }

  private static Map<UUID, Map<String, Feature>> revisionsOf(
      Map<UUID, Map<String, LastMapped>> lastMapped) {
    var revisions = new HashMap<UUID, Map<String, Feature>>();
    lastMapped.forEach(
        (sourceId, ofSource) -> {
          var bySource = new HashMap<String, Feature>();
          ofSource.forEach((objectId, last) -> bySource.put(objectId, last.revision()));
          revisions.put(sourceId, bySource);
        });
    return revisions;
  }

  /** Whether the batch mapped the object again after the request asked to hide it. */
  private static boolean isMappedAfter(LastMapped last, HideRequest request) {
    return last != null && last.sequence() > request.sequence();
  }

  /** What one record of the source mapped, and where it stands in the batch. */
  private record Mapped(UUID sourceId, List<Feature> revisions, int sequence) {}

  /** The last revision the batch mapped of an object, and where. */
  private record LastMapped(Feature revision, int sequence) {}

  /** What became of the objects the batch's records asked to hide. */
  private static final class Counts {
    private int requested;
    private int mappedAgain;
    private int askedAgain;
    private int notOrphaned;
    private int withoutRevision;
    private int hiding;
  }
}
