// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.integration.benchmark;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * The processor application in its own JVM, as it is deployed: production classes and dependencies
 * only, default JVM options, and configuration passed as command-line properties.
 *
 * <p>Test classes are left off the classpath so the application's component scan sees exactly what
 * production sees; plugins come on it as their own entries, as deployed plugins do.
 */
final class ProcessorProcess implements AutoCloseable {

  private static final String MAIN_CLASS = "com.opencop.processor.OpenCopProcessorApp";
  private static final String TEST_CLASSES_DIRECTORY = "test-classes";
  private static final Duration SHUTDOWN_TIMEOUT = Duration.ofSeconds(30);
  // Surefire and Failsafe launch tests through a manifest-only jar; this property holds the real
  // test classpath.
  private static final String TEST_CLASSPATH_PROPERTY = "surefire.test.class.path";

  private final Process process;
  private final Path logFile;

  private ProcessorProcess(Process process, Path logFile) {
    this.process = process;
    this.logFile = logFile;
  }

  /**
   * @param plugins classpath entries holding plugins the application discovers as deployed ones
   */
  static ProcessorProcess start(Map<String, String> properties, Path logFile, List<Path> plugins)
      throws IOException {
    Files.createDirectories(logFile.getParent());
    var command = new ArrayList<String>();
    command.add(javaExecutable());
    command.add("-cp");
    command.add(
        Stream.concat(Stream.of(productionClasspath()), plugins.stream().map(Path::toString))
            .collect(Collectors.joining(File.pathSeparator)));
    command.add(MAIN_CLASS);
    properties.forEach((key, value) -> command.add("--" + key + "=" + value));
    var process =
        new ProcessBuilder(command)
            .redirectErrorStream(true)
            .redirectOutput(logFile.toFile())
            .start();
    return new ProcessorProcess(process, logFile);
  }

  void requireAlive() {
    if (!process.isAlive()) {
      throw new IllegalStateException(
          "Processor exited with code " + process.exitValue() + "; see " + logFile);
    }
  }

  @Override
  public void close() throws InterruptedException {
    process.destroy();
    if (!process.waitFor(SHUTDOWN_TIMEOUT.toSeconds(), TimeUnit.SECONDS)) {
      process.destroyForcibly();
    }
  }

  private static String javaExecutable() {
    return ProcessHandle.current()
        .info()
        .command()
        .orElseThrow(() -> new IllegalStateException("Cannot locate the running java executable"));
  }

  private static String productionClasspath() {
    return Arrays.stream(
            System.getProperty(TEST_CLASSPATH_PROPERTY, System.getProperty("java.class.path"))
                .split(File.pathSeparator))
        .filter(entry -> !Path.of(entry).endsWith(TEST_CLASSES_DIRECTORY))
        .collect(Collectors.joining(File.pathSeparator));
  }
}
