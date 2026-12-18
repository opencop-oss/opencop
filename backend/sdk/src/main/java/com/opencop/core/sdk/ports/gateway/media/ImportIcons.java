// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.media;

import com.opencop.core.sdk.model.media.BundledIcon;
import com.opencop.core.sdk.model.media.BundledIcons;
import com.opencop.core.sdk.model.media.IconOwner;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;

/**
 * The icons an imported archive bundles, kept once per image and linked to the layer or source it
 * was imported into, whose readers may read them. They are scoped media, no user's, so only their
 * owners' readers ever read them. An archive's images are read before it is mapped, and only those
 * its mapped features name are kept after, so a file its mapper refuses keeps none.
 */
public interface ImportIcons {

  /**
   * Reads the images an archive bundles as icons, keeping none. A file that is no archive bundles
   * none.
   *
   * @return the file for its mapper to read, and the images it bundles
   * @throws IOException when the archive cannot be read, or holds more than an archive may
   */
  BundledIcons read(byte[] file) throws IOException;

  /**
   * Keeps each icon, once per image whoever imported it, and links it to the owner, so keeping it
   * again keeps nothing more.
   *
   * @return how many of the icons were stored new, rather than kept already
   * @throws UncheckedIOException when the media store fails to take an icon, to be tried again
   */
  int keep(List<BundledIcon> icons, IconOwner owner);
}
