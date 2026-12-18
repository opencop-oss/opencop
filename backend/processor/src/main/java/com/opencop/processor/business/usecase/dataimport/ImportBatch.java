// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.dataimport;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.policy.integration.connection.ConnectionWritePolicy;
import com.opencop.core.sdk.model.provenance.FeatureProvenance;
import com.opencop.processor.business.model.dataimport.HiddenImport;
import com.opencop.processor.business.model.dataimport.ImportGroupChange;
import com.opencop.processor.business.model.dataimport.ImportKey;
import com.opencop.processor.business.model.dataimport.ImportRecordWrites;
import com.opencop.processor.business.model.dataimport.ImportView;
import com.opencop.processor.business.model.objectgroup.ReportedGroupChanges;
import com.opencop.processor.business.usecase.livemap.StaleRevisions;
import com.opencop.processor.ports.gateway.dataimport.ImportRecordStore;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.geojson.Feature;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * What one raw batch does to its sources' imports, applied in the batch's order over an {@link
 * ImportView} of each import, given the objects stored for it the first time a hide or a change by
 * import needs them.
 *
 * <p>The batch is then written in three moments. Before it is published, {@link #write()} records
 * what the batch produced and forgets the imports it forgot, in the caller's transaction, for the
 * sources still live, and gives the {@link WrittenImports} the next two moments are made on, so
 * neither can come before it. {@link WrittenImports#hidden()} builds the revisions hiding what each
 * hide saw, to publish with the batch. Once the batch is published, {@link
 * WrittenImports#forgetHidden()} forgets what each hide saw: a batch that fails to publish forgets
 * none of it, and hides it again when tried again.
 */
public final class ImportBatch {

  private static final Logger log = LoggerFactory.getLogger(ImportBatch.class);

  private final ImportRecordStore store;
  private final StaleRevisions staleRevisions;
  private final Map<ImportKey, ImportView> imports = new LinkedHashMap<>();

  /** The last revision the batch's imports mapped of each object, by source. */
  private final Map<UUID, Map<String, Feature>> mapped = new HashMap<>();

  ImportBatch(ImportRecordStore store, StaleRevisions staleRevisions) {
    this.store = store;
    this.staleRevisions = staleRevisions;
  }

  /**
   * The import produced these objects of its source, as one of its records was mapped: each with
   * the revision the record mapped of it, which a hide later in the batch takes it off the live map
   * by while none is stored yet.
   */
  public void produced(UUID sourceId, UUID importId, Map<String, Feature> revisions) {
    if (!revisions.isEmpty()) {
      view(sourceId, importId).produced(revisions.keySet());
      mapped.computeIfAbsent(sourceId, _ -> new HashMap<>()).putAll(revisions);
    }
  }

  /**
   * The host was told to hide the import: what it produced up to here is taken off the live map.
   *
   * @param provenance the provenance of the instruction's record, which the hiding revisions carry
   */
  public void hide(UUID sourceId, UUID importId, FeatureProvenance provenance) {
    viewWithStored(sourceId, importId).hide(provenance);
  }

  /** The host was told to forget the import: what it produced up to here is left as it is. */
  public void forget(UUID sourceId, UUID importId) {
    view(sourceId, importId).forget();
  }

  /** The change by import as the integration's Group Changes, for what the import holds here. */
  public ReportedGroupChanges grouped(ImportGroupChange change) {
    var objectIds = viewWithStored(change.source(), change.importId()).objects();
    log.debug(
        "Import {} of source {} holds {} objects for a {} of Object Group {}, if admitted",
        change.importId(),
        change.source(),
        objectIds.size(),
        change.kind(),
        change.groupKey());
    return change.reported(objectIds);
  }

  /** Whether the batch has anything to write to the import record, or to hide. */
  public boolean hasWrites() {
    return imports.values().stream().anyMatch(ImportView::writes);
  }

  /**
   * Writes what the batch produced and forgot, holding each source it writes for, in the caller's
   * transaction: a source no longer live records nothing, and forgets and hides nothing either, its
   * archive having forgotten its imports and taken its objects off the live map. A batch with
   * nothing to write holds no source.
   *
   * @return the imports as written, to hide and then forget what their hides saw
   */
  public WrittenImports write() {
    var sources = new LinkedHashSet<UUID>();
    imports.values().stream()
        .filter(ImportView::writes)
        .forEach(view -> sources.add(view.key().sourceId()));
    // Nothing is written for a source until the store, holding it, finds it live.
    var admitted = new HashSet<UUID>();
    if (!sources.isEmpty()) {
      store.recordWrites(sources, held -> writesGiven(held, admitted));
    }
    return new WrittenImports(Set.copyOf(admitted));
  }

  /**
   * The batch's imports as written, for the sources found live: only a write gives them, so what
   * they hide and forget is always what was written.
   */
  public final class WrittenImports {

    private final Set<UUID> written;

    /**
     * How many objects each import's hides take off the live map, logged once the batch carrying
     * them is published: a batch that fails is tried again, or dead-lettered, and hid nothing.
     */
    private final Map<ImportKey, Integer> hiding = new LinkedHashMap<>();

    private WrittenImports(Set<UUID> written) {
      this.written = written;
    }

    /** The revisions hiding what each hide of a written source saw, to publish with the batch. */
    public List<HiddenImport> hidden() {
      var hidden = new ArrayList<HiddenImport>();
      for (var view : writtenViews()) {
        for (var hide : view.hides()) {
          var revisions = hide(view.key(), hide);
          hiding.merge(
              view.key(), revisions.map(each -> each.revisions().size()).orElse(0), Integer::sum);
          revisions.ifPresent(hidden::add);
        }
      }
      return hidden;
    }

    /**
     * Forgets what each hide saw, once the batch is published, but for objects the import produced
     * again after the hide, which stay recorded, and logs what each import's hides took off the
     * map.
     */
    public void forgetHidden() {
      for (var view : writtenViews()) {
        var hidden = view.hiddenToForget();
        if (!hidden.isEmpty()) {
          store.forget(view.key().sourceId(), view.key().importId(), hidden);
        }
      }
      hiding.forEach(
          (key, objects) ->
              log.info(
                  "Import {} of source {} hidden: {} objects",
                  key.importId(),
                  key.sourceId(),
                  objects));
    }

    private List<ImportView> writtenViews() {
      return imports.values().stream()
          .filter(view -> view.writes() && written.contains(view.key().sourceId()))
          .toList();
    }
  }

  /**
   * What the batch writes given its sources as held, adding to {@code admitted} each found live.
   */
  private ImportRecordWrites writesGiven(
      Map<UUID, Optional<HeldConnection>> held, Set<UUID> admitted) {
    var forgotten = new LinkedHashSet<ImportKey>();
    var recorded = new LinkedHashMap<ImportKey, Set<String>>();
    for (var view : imports.values()) {
      var sourceId = view.key().sourceId();
      if (!view.writes() || !isLive(sourceId, held.getOrDefault(sourceId, Optional.empty()))) {
        continue;
      }
      admitted.add(sourceId);
      if (view.forgetsStored()) {
        forgotten.add(view.key());
      }
      if (view.forgot()) {
        log.info(
            "Import {} of source {} forgotten, its objects left", view.key().importId(), sourceId);
      }
      var rows = view.rowsToRecord();
      if (!rows.isEmpty()) {
        recorded.put(view.key(), rows);
      }
    }
    return new ImportRecordWrites(forgotten, recorded);
  }

  private static boolean isLive(UUID sourceId, Optional<HeldConnection> held) {
    if (ConnectionWritePolicy.liveness(held) instanceof ConnectionWriteAccess.Refused(var reason)) {
      log.debug("Imports of source {} not recorded: refused as {}", sourceId, reason);
      return false;
    }
    return true;
  }

  /**
   * Each object the hide saw is taken off the live map from its latest stored revision or, with
   * none stored yet, from the last one the batch mapped of it, as when the batch holds an import
   * and its hide both. An object an earlier batch mapped and persisting has not stored yet has
   * nothing to hide it from, so it stays.
   */
  private Optional<HiddenImport> hide(ImportKey key, ImportView.Hide hide) {
    if (hide.saw().isEmpty()) {
      return Optional.empty();
    }
    var hidingRevisions =
        staleRevisions.hide(
            key.sourceId(), hide.saw(), mapped.getOrDefault(key.sourceId(), Map.of()));
    for (var objectId : hidingRevisions.unreadable()) {
      log.warn(
          "Stored revision names another object or cannot be read, not hidden: source={} objectId={}",
          key.sourceId(),
          objectId);
    }
    var unhidden = hidingRevisions.withoutRevision().size();
    if (unhidden > 0) {
      log.warn(
          "Import {} of source {}: {} of its {} objects have no stored revision, nor one mapped in"
              + " this batch, to hide, and stay",
          key.importId(),
          key.sourceId(),
          unhidden,
          hide.saw().size());
    }
    return Optional.of(
        new HiddenImport(
            key.sourceId(), key.importId(), hide.provenance(), hidingRevisions.revisions()));
  }

  private ImportView view(UUID sourceId, UUID importId) {
    return imports.computeIfAbsent(new ImportKey(sourceId, importId), ImportView::new);
  }

  /** The import's view, given the objects stored for it the first time they are needed. */
  private ImportView viewWithStored(UUID sourceId, UUID importId) {
    var view = view(sourceId, importId);
    if (view.needsStored()) {
      view.stored(store.objectIds(sourceId, importId));
    }
    return view;
  }
}
