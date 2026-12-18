// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * What reading an imported file's bundled icons leaves for its mapper, none of them kept yet.
 *
 * @param file the file to map: an archive without the images it bundles, any other file as it came
 * @param icons the images it bundles, for its mapped features to name
 * @param documents the paths of the archive's KML documents, which its features' hrefs are relative
 *     to, in the archive's order
 */
public record BundledIcons(byte[] file, List<BundledIcon> icons, List<String> documents) {

  /** No file, and no icons: what a mapping that reads no imported file has. */
  public static final BundledIcons NONE = new BundledIcons(new byte[0], List.of(), List.of());

  public BundledIcons {
    Objects.requireNonNull(file, "file");
    icons = List.copyOf(Objects.requireNonNull(icons, "icons"));
    documents = List.copyOf(Objects.requireNonNull(documents, "documents"));
  }

  /** A file that bundles no icons, to map as it came. */
  public static BundledIcons none(byte[] file) {
    return new BundledIcons(file, List.of(), List.of());
  }

  /** The icon the archive holds at that path. */
  public Optional<BundledIcon> at(String path) {
    return icons.stream().filter(icon -> icon.path().equals(path)).findFirst();
  }

  /**
   * The first icon the archive holds at that path, its case aside, as a file made where case does
   * not matter names it.
   */
  public Optional<BundledIcon> atIgnoringCase(String path) {
    return icons.stream().filter(icon -> icon.path().equalsIgnoreCase(path)).findFirst();
  }
}
