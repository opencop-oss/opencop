// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.integration.benchmark;

import com.opencop.processor.integration.benchmark.plugin.BenchmarkIngressMappingConfiguration;
import com.opencop.processor.integration.benchmark.plugin.BenchmarkIntegration;
import java.io.IOException;
import java.net.URISyntaxException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * Lays the benchmark plugin out as a plugin is shipped: its own classes and its capability index,
 * apart from every other test class, so the processor discovers it the way it discovers any plugin
 * and sees nothing else of the tests.
 *
 * <p>The processor hosts only ingress mapping, so that is all the plugin registers. The index is
 * written here rather than kept as a test resource, which would register the plugin in every other
 * test that starts the processor in the test JVM.
 */
final class BenchmarkPlugin {

  private static final String CAPABILITY_INDEX = "META-INF/opencop/integration-capabilities/v1";
  private static final String CLASS_SUFFIX = ".class";

  private BenchmarkPlugin() {}

  /** Writes the plugin under the directory and returns it, to put on the processor's classpath. */
  static Path install(Path directory) throws IOException {
    var packagePath = BenchmarkIntegration.class.getPackageName().replace('.', '/');
    var compiled = testClasses().resolve(packagePath);
    var target = directory.resolve(packagePath);
    Files.createDirectories(target);
    try (var classes = Files.list(compiled)) {
      for (var file : classes.filter(path -> path.toString().endsWith(CLASS_SUFFIX)).toList()) {
        Files.copy(file, target.resolve(file.getFileName()), StandardCopyOption.REPLACE_EXISTING);
      }
    }
    var index = directory.resolve(CAPABILITY_INDEX);
    Files.createDirectories(index);
    Files.writeString(
        index.resolve("ingress-mapping.imports"),
        BenchmarkIngressMappingConfiguration.class.getName());
    return directory;
  }

  private static Path testClasses() {
    try {
      return Path.of(
          BenchmarkIntegration.class.getProtectionDomain().getCodeSource().getLocation().toURI());
    } catch (URISyntaxException e) {
      throw new IllegalStateException("Cannot locate the compiled benchmark plugin", e);
    }
  }
}
