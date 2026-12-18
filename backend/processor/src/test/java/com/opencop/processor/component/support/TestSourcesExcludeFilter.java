// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.component.support;

import java.io.IOException;
import org.springframework.boot.context.TypeExcludeFilter;
import org.springframework.core.type.classreading.MetadataReader;
import org.springframework.core.type.classreading.MetadataReaderFactory;

/**
 * Keeps classes compiled from test sources out of the application's component scan, so a test can
 * boot the processor exactly as production assembles it. Other tests' configuration classes share
 * the processor's packages and would otherwise be scanned in alongside it.
 */
public class TestSourcesExcludeFilter extends TypeExcludeFilter {

  private static final String TEST_CLASSES_DIRECTORY = "/test-classes/";
  private static final String TEST_JAR_SUFFIX = "-tests.jar!";

  @Override
  public boolean match(MetadataReader metadataReader, MetadataReaderFactory metadataReaderFactory)
      throws IOException {
    var location = metadataReader.getResource().getURL().toString();
    return location.contains(TEST_CLASSES_DIRECTORY) || location.contains(TEST_JAR_SUFFIX);
  }

  @Override
  public boolean equals(Object other) {
    return other != null && getClass() == other.getClass();
  }

  @Override
  public int hashCode() {
    return getClass().hashCode();
  }
}
