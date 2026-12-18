// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.dataimport;

import com.opencop.core.sdk.model.provenance.FeatureProvenance;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * One import as a raw batch sees it, step by step: the objects stored for it, given once they are
 * needed, and those the batch produced for it since. A forget or a hide empties the view, so a
 * change by import after either finds nothing, and one before either finds everything the import
 * produced up to it.
 */
public final class ImportView {

  private final ImportKey key;
  private Set<String> stored;

  /** Whether a hide or a forget took the stored objects out of the view. */
  private boolean cleared;

  /** Whether a forget took them out first, so they are deleted before the batch is published. */
  private boolean forgetsStored;

  private boolean forgot;
  private final Set<String> producedSinceCleared = new LinkedHashSet<>();
  private final Set<String> producedInBatch = new LinkedHashSet<>();
  private final List<Hide> hides = new ArrayList<>();

  public ImportView(ImportKey key) {
    this.key = Objects.requireNonNull(key, "key");
  }

  /** A hide, with what it saw of its import. */
  public record Hide(Set<String> saw, FeatureProvenance provenance) {

    public Hide {
      saw = Set.copyOf(Objects.requireNonNull(saw, "saw"));
      Objects.requireNonNull(provenance, "provenance");
    }
  }

  public ImportKey key() {
    return key;
  }

  /**
   * Whether the objects stored for the import must be given before a hide or a change by import
   * reads the view: they must until a hide or forget empties it, and only once.
   */
  public boolean needsStored() {
    return stored == null && !cleared;
  }

  /** The objects stored for the import before the batch. */
  public void stored(Set<String> objectIds) {
    stored = new LinkedHashSet<>(objectIds);
  }

  public void produced(Set<String> objectIds) {
    producedSinceCleared.addAll(objectIds);
    producedInBatch.addAll(objectIds);
  }

  public void hide(FeatureProvenance provenance) {
    hides.add(new Hide(objects(), provenance));
    clear();
  }

  /** A forget before any hide deletes the stored objects; after one, the hide forgets them. */
  public void forget() {
    if (!cleared) {
      forgetsStored = true;
    }
    forgot = true;
    clear();
  }

  /**
   * What the import holds here: the stored objects, until a hide or forget, and what the batch
   * produced for it since.
   *
   * @throws IllegalStateException when the stored objects are needed and were not given
   */
  public Set<String> objects() {
    if (needsStored()) {
      throw new IllegalStateException("The objects stored for import " + key + " were not given");
    }
    var objects = new LinkedHashSet<String>();
    if (!cleared) {
      objects.addAll(stored);
    }
    objects.addAll(producedSinceCleared);
    return objects;
  }

  /** Whether the batch writes anything for the import, or hides any of it. */
  public boolean writes() {
    return forgot || !producedInBatch.isEmpty() || !hides.isEmpty();
  }

  /** Whether the batch deletes every object stored for the import before it is published. */
  public boolean forgetsStored() {
    return forgetsStored;
  }

  public boolean forgot() {
    return forgot;
  }

  public List<Hide> hides() {
    return List.copyOf(hides);
  }

  /**
   * What the batch produced that is recorded before it is published: what the import holds at the
   * end of the batch, and what a hide saw, which the hide forgets once it is published.
   */
  public Set<String> rowsToRecord() {
    var rows = new LinkedHashSet<>(producedSinceCleared);
    hides.forEach(hide -> rows.addAll(hide.saw()));
    rows.retainAll(producedInBatch);
    return rows;
  }

  /**
   * What the hides saw, forgotten once the batch is published, but for objects the import produced
   * again after the last hide or forget, which stay recorded.
   */
  public Set<String> hiddenToForget() {
    var rows = new LinkedHashSet<String>();
    hides.forEach(hide -> rows.addAll(hide.saw()));
    rows.removeAll(producedSinceCleared);
    return rows;
  }

  private void clear() {
    cleared = true;
    producedSinceCleared.clear();
  }
}
