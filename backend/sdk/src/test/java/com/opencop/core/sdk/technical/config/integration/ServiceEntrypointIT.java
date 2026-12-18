// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.config.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import ch.qos.logback.classic.LoggerContext;
import ch.qos.logback.core.Appender;
import com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability;
import com.opencop.core.sdk.business.model.integration.geocoding.GeocoderDescriptor;
import com.opencop.core.sdk.business.model.integration.geocoding.GeocodingAnswer;
import com.opencop.core.sdk.business.model.integration.geocoding.GeocodingSearchQuery;
import com.opencop.core.sdk.business.registry.integration.geocoding.GeocoderRegistry;
import com.opencop.core.sdk.integration.builtin.business.model.NativeIntegration;
import com.opencop.core.sdk.integration.nominatim.technical.config.NominatimGeocoderProperties;
import com.opencop.core.sdk.ports.integration.geocoding.ForwardGeocoding;
import com.opencop.core.sdk.technical.config.integration.geocoding.GeocoderRegistryConfiguration;
import io.micrometer.common.KeyValues;
import io.micrometer.observation.ObservationRegistry;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.jar.Attributes;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;
import java.util.jar.JarOutputStream;
import java.util.jar.Manifest;
import java.util.zip.CRC32;
import org.apache.commons.logging.LogFactory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import org.springframework.aop.support.AopUtils;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.loader.launch.Archive;
import org.springframework.boot.loader.launch.JarLauncher;
import org.springframework.boot.loader.launch.PropertiesLauncher;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.core.SpringVersion;
import org.springframework.expression.spel.standard.SpelExpressionParser;

/** Runs the image launcher against a packaged Boot jar on the same JDK as Failsafe. */
class ServiceEntrypointIT {
  private static final String JDK_OPTIONS = "JDK_JAVA_OPTIONS";
  private static final List<String> JVM_OPTION_VARIABLES =
      List.of("JAVA_TOOL_OPTIONS", JDK_OPTIONS, "_JAVA_OPTIONS");

  private static final String COLLIDING_RESOURCE = "launcher-fixture.txt";
  private static final String LIBRARY_RESOURCE = "library-fixture.txt";
  private static final String EXTERNAL_RESOURCE = "external-fixture.txt";
  private static final String COMPETING_ARCHIVE_RESOURCE = "competing-archive-fixture.txt";
  private static final String EXTERNAL_OVERLAP = "external-overlap-fixture.txt";
  private static final String NESTED_ZIP_RESOURCE = "nested-zip-fixture.txt";
  private static final String HOST_LIBRARY = "host-fixture.jar";
  private static final String EXTERNAL_GEOCODER_BEAN = "packagedExternalGeocoder";

  @TempDir Path work;

  private Path appJar;
  private Path plugins;
  private Path entrypoint;
  private Path optionsFile;

  @BeforeEach
  void packageFixture() throws Exception {
    plugins = Files.createDirectory(work.resolve("plugins"));
    var loaderHome = Files.createDirectory(work.resolve("loader-home"));
    appJar = work.resolve("app.jar");
    packageHostArchive();
    packageExternalArchive();
    var script = Files.readString(Path.of("..", "scripts", "service-entrypoint.sh"));
    var timeout = resolveGnuTimeout();
    entrypoint =
        Files.writeString(
            work.resolve("entrypoint.sh"),
            script
                .replace("app_jar=/app/app.jar", "app_jar=\"" + appJar + "\"")
                .replace("plugin_dir=/app/plugins", "plugin_dir=\"" + plugins + "\"")
                .replace("/usr/bin/timeout ", "'" + timeout.replace("'", "'\\''") + "' ")
                .replace(
                    "loader_home=/usr/local/lib/opencop-loader",
                    "loader_home=\"" + loaderHome + "\""));
    optionsFile =
        Files.writeString(
            work.resolve("options.txt"), "-Dloader.main=" + Alternate.class.getName());
  }

  private String resolveGnuTimeout() throws IOException, InterruptedException {
    var output = work.resolve("timeout-path");
    var probe =
        new ProcessBuilder(
                "bash",
                "-p",
                "-c",
                """
                for command in /usr/bin/timeout gtimeout timeout; do
                  path="$(type -P "$command")" || continue
                  [[ "$path" == /* ]] || continue
                  version="$("$path" --version 2>/dev/null)" || continue
                  if [[ "$version" == 'timeout (GNU coreutils)'* ]]; then
                    printf '%s' "$path"
                    exit 0
                  fi
                done
                exit 1
                """)
            .redirectOutput(output.toFile())
            .start();
    awaitLauncher(probe, 5);
    assertThat(probe.exitValue())
        .as("GNU coreutils timeout is required (gtimeout on macOS)")
        .isZero();
    return Files.readString(output);
  }

  private void packageHostArchive() throws Exception {
    packageHostArchive(Host.class, List.of());
  }

  private void packageHostArchive(Class<?> startClass, List<Path> libraries) throws Exception {
    var bootLoader =
        Path.of(
            PropertiesLauncher.class.getProtectionDomain().getCodeSource().getLocation().toURI());
    var manifest = new Manifest();
    manifest.getMainAttributes().put(Attributes.Name.MANIFEST_VERSION, "1.0");
    manifest.getMainAttributes().put(Attributes.Name.MAIN_CLASS, JarLauncher.class.getName());
    manifest.getMainAttributes().putValue("Start-Class", startClass.getName());
    try (var source = new JarFile(bootLoader.toFile());
        var app = new JarOutputStream(Files.newOutputStream(appJar), manifest)) {
      for (var entry : source.stream().filter(e -> e.getName().endsWith(".class")).toList()) {
        app.putNextEntry(new JarEntry(entry.getName()));
        try (var bytes = source.getInputStream(entry)) {
          bytes.transferTo(app);
        }
      }
      app.putNextEntry(new JarEntry("BOOT-INF/classes/"));
      writeMarker(app, "BOOT-INF/classes/" + COLLIDING_RESOURCE, 'h');
      for (var type : List.of(startClass, Alternate.class, HostCollision.class)) {
        copyClass(app, "BOOT-INF/classes/", type);
      }
      var libraryBytes = new ByteArrayOutputStream();
      try (var library = new JarOutputStream(libraryBytes)) {
        copyClass(library, "", LibraryCollision.class);
        writeMarker(library, LIBRARY_RESOURCE, 'l');
      }
      app.putNextEntry(storedEntry("BOOT-INF/lib/" + HOST_LIBRARY, libraryBytes.toByteArray()));
      libraryBytes.writeTo(app);
      for (var library : libraries) {
        var bytes = Files.readAllBytes(library);
        app.putNextEntry(storedEntry("BOOT-INF/lib/" + library.getFileName(), bytes));
        app.write(bytes);
      }
    }
  }

  @Test
  void packagedLaunch_reportsTheExternalGeocoderDeclarationAndInstance() throws Exception {
    packageReportingHostArchive();
    var externalJar = plugins.resolve("external-geocoder.jar");
    try (var plugin = new JarOutputStream(Files.newOutputStream(externalJar))) {
      for (var type : List.of(ExternalGeocoderConfiguration.class, ExternalGeocoder.class)) {
        copyClass(plugin, "", type);
      }
      plugin.putNextEntry(
          new JarEntry("META-INF/opencop/integration-capabilities/v1/geocoding.imports"));
      plugin.write(
          (ExternalGeocoderConfiguration.class.getName() + "\n").getBytes(StandardCharsets.UTF_8));
    }

    var result =
        launch(Map.of(JDK_OPTIONS, "-D" + NominatimGeocoderProperties.PREFIX + ".enabled=false"));
    var source = externalJar.toUri().toURL().toExternalForm();
    var expectedCapability = "capabilities=GEOCODING(GeocoderCapability) ";
    result.assertStatus(0);
    assertThat(
            result
                .output()
                .lines()
                .filter(
                    line ->
                        line.contains(
                            "Integration contribution match bean=" + EXTERNAL_GEOCODER_BEAN + " ")))
        .as("external geocoder declaration in:%n%s", result.output())
        .singleElement()
        .satisfies(
            line ->
                assertThat(line)
                    .contains(expectedCapability)
                    .contains("declaredBy=" + ExternalGeocoderConfiguration.class.getName() + " ")
                    .contains("declarationSource=" + source + " "));
    assertThat(
            result
                .output()
                .lines()
                .filter(
                    line ->
                        line.contains(
                            "Integration contribution instance bean="
                                + EXTERNAL_GEOCODER_BEAN
                                + " ")))
        .as("external geocoder instance in:%n%s", result.output())
        .singleElement()
        .satisfies(
            line ->
                assertThat(line)
                    .contains(expectedCapability)
                    .contains("implementation=" + ExternalGeocoder.class.getName() + " ")
                    .endsWith("implementationSource=" + source));
  }

  private void packageReportingHostArchive() throws Exception {
    // Embed only the runtime libraries needed by this packaged host. The child has no test
    // classpath, and the geocoder and its discovery index exist only in the external archive.
    var libraries = new ArrayList<Path>();
    var packagedSdkJar = System.getProperty("packaged.sdk.jar");
    assertThat(packagedSdkJar)
        .as("packaged.sdk.jar must be set. Run Maven verify from the SDK module.")
        .isNotBlank();
    var sdkJar = Path.of(packagedSdkJar);
    assertThat(sdkJar)
        .as(
            "Expected a regular packaged SDK JAR at %s. Run Maven verify from the SDK module.",
            sdkJar)
        .isRegularFile();
    libraries.add(sdkJar);
    for (var type :
        List.of(
            AnnotationConfigApplicationContext.class,
            DefaultListableBeanFactory.class,
            SpringVersion.class,
            SpelExpressionParser.class,
            AopUtils.class,
            LogFactory.class,
            ObservationRegistry.class,
            KeyValues.class,
            ConditionalOnProperty.class,
            EnableConfigurationProperties.class,
            LoggerFactory.class,
            LoggerContext.class,
            Appender.class)) {
      libraries.add(Path.of(type.getProtectionDomain().getCodeSource().getLocation().toURI()));
    }
    packageHostArchive(ReportingHost.class, libraries);
  }

  private void packageExternalArchive() throws IOException {
    // The later URL has the same external-only resource plus a marker proving it was loaded.
    try (var competing =
        new JarOutputStream(Files.newOutputStream(plugins.resolve("z-competing-fixture.jar")))) {
      writeMarker(competing, EXTERNAL_RESOURCE, 'c');
      writeMarker(competing, COMPETING_ARCHIVE_RESOURCE, 'c');
    }
    try (var plugin =
        new JarOutputStream(Files.newOutputStream(plugins.resolve("external-fixture.jar")))) {
      for (var type : List.of(ExternalOnly.class, HostCollision.class, LibraryCollision.class)) {
        copyClass(plugin, "", type);
      }
      writeMarker(plugin, COLLIDING_RESOURCE, 'p');
      writeMarker(plugin, LIBRARY_RESOURCE, 'p');
      writeMarker(plugin, EXTERNAL_RESOURCE, 'e');
    }
    var nested = Files.createDirectory(plugins.resolve("nested"));
    try (var archive =
        new JarOutputStream(Files.newOutputStream(nested.resolve("external-nested.zip")))) {
      writeMarker(archive, NESTED_ZIP_RESOURCE, 'z');
    }
  }

  private static void copyClass(JarOutputStream jar, String prefix, Class<?> type)
      throws IOException {
    var entry = type.getName().replace('.', '/') + ".class";
    jar.putNextEntry(new JarEntry(prefix + entry));
    try (var bytes = Objects.requireNonNull(type.getResourceAsStream("/" + entry))) {
      bytes.transferTo(jar);
    }
  }

  private static void writeMarker(JarOutputStream jar, String path, char marker)
      throws IOException {
    jar.putNextEntry(new JarEntry(path));
    jar.write(marker);
  }

  private static JarEntry storedEntry(String path, byte[] contents) {
    var entry = new JarEntry(path);
    var crc = new CRC32();
    crc.update(contents);
    entry.setMethod(JarEntry.STORED);
    entry.setSize(contents.length);
    entry.setCrc(crc.getValue());
    return entry;
  }

  static List<String> jvmOptionVariables() {
    return JVM_OPTION_VARIABLES;
  }

  @Test
  void externalArchiveOrdering_isStableAcrossOppositeDirectoryEnumeration() throws Exception {
    var directory = Files.createDirectory(work.resolve("competing-archives"));
    var first = writeExternalOverlap(directory.resolve("a-first.jar"), 'a');
    var last = writeExternalOverlap(directory.resolve("z-last.jar"), 'z');

    var forward = orderedArchives(directory, first, last);
    var reversed = orderedArchives(directory, last, first);

    assertThat(forward).containsExactly(first.toUri().toURL(), last.toUri().toURL());
    assertThat(reversed).containsExactlyElementsOf(forward);
    assertThat(firstOverlapByte(forward)).isEqualTo('a');
    assertThat(firstOverlapByte(reversed)).isEqualTo('a');
  }

  private static Path writeExternalOverlap(Path archive, char marker) throws IOException {
    try (var jar = new JarOutputStream(Files.newOutputStream(archive))) {
      writeMarker(jar, EXTERNAL_OVERLAP, marker);
    }
    return archive;
  }

  private static List<URL> orderedArchives(Path directory, Path first, Path last) throws Exception {
    // Control only File.listFiles; Archive.create and its ordering are the real Boot loader.
    var enumerated =
        new File(directory.toString()) {
          @Override
          public File[] listFiles() {
            return new File[] {first.toFile(), last.toFile()};
          }
        };
    try (var archive = Archive.create(enumerated)) {
      return List.copyOf(archive.getClassPathUrls(entry -> !entry.isDirectory()));
    }
  }

  private static char firstOverlapByte(List<URL> urls) throws IOException {
    try (var loader = new URLClassLoader(urls.toArray(URL[]::new), null);
        var resource = Objects.requireNonNull(loader.getResourceAsStream(EXTERNAL_OVERLAP))) {
      return (char) resource.read();
    }
  }

  @Test
  void packagedLaunch_discoversExternalArtifactsAndKeepsHostPrecedence() throws Exception {
    var result =
        launch(
            Map.of(
                "JAVA_TOOL_OPTIONS",
                "-Dotel.instrumentation.micrometer.enabled=true",
                JDK_OPTIONS,
                "--enable-native-access=ALL-UNNAMED -Dtrace.fixture=\"trace destination @inline\""));
    result.assertStatus(0);
    assertThat(result.output())
        .contains(
            "HOST:trace destination @inline:two words:h",
            "libraryResource=l",
            "externalResource=e",
            "competingArchiveResource=c",
            "nestedZipResource=z",
            "externalOnly=file:" + plugins.toUri().getRawPath() + "external-fixture.jar");
    assertThat(result.output().lines().filter(line -> line.startsWith("hostCollision=")))
        .singleElement()
        .asString()
        .startsWith("hostCollision=jar:nested:")
        .contains("!BOOT-INF/classes/");
    assertThat(result.output().lines().filter(line -> line.startsWith("libraryCollision=")))
        .singleElement()
        .asString()
        .startsWith("libraryCollision=jar:nested:")
        .contains("!BOOT-INF/lib/" + HOST_LIBRARY + "!/");
  }

  @Test
  void packagedLaunch_ignoresLooseLoaderInputsInTheWorkingDirectory() throws Exception {
    var classes = Files.createDirectories(work.resolve("BOOT-INF/classes"));
    Files.writeString(classes.resolve(COLLIDING_RESOURCE), "x");
    var classFile = HostCollision.class.getName().replace('.', '/') + ".class";
    var looseClass = classes.resolve(classFile);
    Files.createDirectories(looseClass.getParent());
    try (var bytes =
        Objects.requireNonNull(HostCollision.class.getResourceAsStream("/" + classFile))) {
      Files.copy(bytes, looseClass);
    }
    var library = Files.createDirectories(work.resolve("BOOT-INF/lib")).resolve("loose.jar");
    try (var jar = new JarOutputStream(Files.newOutputStream(library))) {
      writeMarker(jar, LIBRARY_RESOURCE, 'y');
    }

    var properties =
        Files.writeString(
            work.resolve("loader.properties"), "loader.main=" + Alternate.class.getName() + "\n");
    assertPackagedHostWins(launch(Map.of()));

    Files.delete(properties);
    var metadata = Files.createDirectory(work.resolve("META-INF"));
    Files.writeString(
        metadata.resolve("MANIFEST.MF"),
        "Manifest-Version: 1.0\nStart-Class: " + Alternate.class.getName() + "\n\n");
    assertPackagedHostWins(launch(Map.of()));
  }

  private static void assertPackagedHostWins(LaunchResult result) {
    result.assertStatus(0);
    assertThat(result.output())
        .contains(
            "HOST:null:two words:h",
            "libraryResource=l",
            "externalResource=e",
            "nestedZipResource=z",
            "hostCollision=jar:nested:")
        .doesNotContain("ALTERNATE");
  }

  @ParameterizedTest
  @MethodSource("jvmOptionVariables")
  void inheritedLoaderMainAndVmOptionsFiles_areRefusedEvenWithPartialQuotes(String variable)
      throws Exception {
    assertAlternateMainRefused(
        variable, "-D'loa'd\"er.\"main=" + Alternate.class.getName(), "-Dloader.*");
    assertAlternateMainRefused(
        variable, "-XX:\"VMOptions\"File=\"" + optionsFile + "\"", "-XX:VMOptionsFile");
  }

  @Test
  void quotedLoaderPath_isRefusedAtLateJvmPrecedence() throws Exception {
    var otherPlugins = Files.createDirectory(work.resolve("other-plugins"));
    Files.writeString(otherPlugins.resolve(COLLIDING_RESOURCE), "p");
    var options = "-D\"loader.path\"=" + otherPlugins + ",BOOT-INF/classes,BOOT-INF/lib," + plugins;
    var unguarded = launch(Map.of("_JAVA_OPTIONS", options), false);
    unguarded.assertStatus(0);
    assertThat(unguarded.output()).contains("HOST:null:two words:p");
    assertRefused("_JAVA_OPTIONS", options, "-Dloader.*");
  }

  @Test
  void quotedJdkArgumentFile_isRefused() throws Exception {
    assertAlternateMainRefused(JDK_OPTIONS, "\"@" + optionsFile + "\"", "@argument-file");
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "--module-path @@ordinary",
        "--class-path @@ordinary",
        "--disable-@files --module-path @ordinary"
      })
  void jdkOptions_preserveNonExpandingAtTokens(String options) throws Exception {
    var result = launch(Map.of(JDK_OPTIONS, options));
    result.assertStatus(0);
    assertThat(result.output()).contains("HOST:null:two words:h");
  }

  @Test
  void multilineQuotedOption_preservesLiteralLoaderTextAndRejectsASeparateLoaderOption()
      throws Exception {
    var trace = "-Dtrace.fixture=\"destination\n-Dloader.main=literal\"";
    var guarded = launch(Map.of(JDK_OPTIONS, trace));
    guarded.assertStatus(0);
    assertThat(guarded.output()).contains("HOST:destination\n-Dloader.main=literal:two words:h");

    assertAlternateMainRefused(
        JDK_OPTIONS, trace + " -Dloader.main=" + Alternate.class.getName(), "-Dloader.*");
  }

  @Test
  void disabledArgumentExpansion_stillRefusesLoaderProperties() throws Exception {
    assertAlternateMainRefused(
        JDK_OPTIONS, "--disable-@files -Dloader.main=" + Alternate.class.getName(), "-Dloader.*");
  }

  @ParameterizedTest
  @ValueSource(strings = {"--class-path", "--module-path"})
  void jdkDisableAtFiles_inOperandPositionKeepsTheJvmRejection(String pathOption) throws Exception {
    var harmlessFile =
        Files.writeString(work.resolve("harmless-options.txt"), "-Dtrace.fixture=from-file");
    var fileOption = "\"@" + harmlessFile + "\"";
    var expanded = launch(Map.of(JDK_OPTIONS, fileOption), false);
    expanded.assertStatus(0);
    assertThat(expanded.output()).contains("HOST:from-file:two words:h");

    var options = Map.of(JDK_OPTIONS, pathOption + " --disable-@files " + fileOption);
    var direct = launch(options, false);
    var guarded = launch(options);
    direct.assertStatus(1);
    guarded.assertStatus(direct.status());
    assertThat(guarded.output())
        .contains("Cannot specify main class in environment variable JDK_JAVA_OPTIONS")
        .doesNotContain("HOST:", "opencop-entrypoint: the plugin launch sets");
    assertThat(direct.output())
        .contains("Cannot specify main class in environment variable JDK_JAVA_OPTIONS");
  }

  private void assertAlternateMainRefused(String variable, String options, String control)
      throws Exception {
    var unguarded = launch(Map.of(variable, options), false);
    unguarded.assertStatus(0);
    assertThat(unguarded.output()).contains("ALTERNATE");
    assertRefused(variable, options, control);
  }

  private void assertRefused(String variable, String options, String control) throws Exception {
    var result = launch(Map.of(variable, options));
    result.assertStatus(78);
    assertThat(result.output())
        .contains(variable + "(" + control + ")")
        .doesNotContain("HOST:", "ALTERNATE", options);
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void packagedLaunch_ignoresInheritedBashStartupSettings(boolean configured) throws Exception {
    var marker = work.resolve("bash-startup-marker");
    var startup =
        Files.writeString(work.resolve("bash-startup.sh"), ": > \"$BASH_STARTUP_MARKER\"\n");
    var result =
        launch(
            Map.of(
                "OPENCOP_PLUGIN_DIR",
                configured ? plugins.toString() : "",
                "BASH_ENV",
                startup.toString(),
                "BASH_STARTUP_MARKER",
                marker.toString(),
                "SHELLOPTS",
                "xtrace",
                "JAVA_TOOL_OPTIONS",
                "-Dtrace.fixture=startup-trace-sentinel"));

    result.assertStatus(0);
    assertThat(marker).doesNotExist();
    assertThat(result.output()).contains("HOST:startup-trace-sentinel:two words:h");
    assertThat(result.output().lines()).noneMatch(line -> line.startsWith("+"));
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void failedWait_confirmsDirectChildExitAndPreservesFailure(boolean interrupted) throws Exception {
    var process = new ProcessBuilder("sleep", "60").start();
    try {
      assertThat(process.isAlive()).isTrue();
      if (interrupted) {
        Thread.currentThread().interrupt();
        assertThatThrownBy(() -> awaitLauncher(process, 30))
            .isInstanceOf(InterruptedException.class);
        assertThat(Thread.currentThread().isInterrupted()).isTrue();
      } else {
        assertThatThrownBy(() -> awaitLauncher(process, 0))
            .isInstanceOf(AssertionError.class)
            .hasMessageContaining("launcher finished");
      }
      assertThat(process.isAlive()).isFalse();
    } finally {
      // Clear the fixture's interrupt before cleanup and return to JUnit.
      Thread.interrupted();
      if (process.isAlive()) {
        process.destroyForcibly().waitFor(5, TimeUnit.SECONDS);
      }
    }
  }

  private LaunchResult launch(Map<String, String> overrides)
      throws IOException, InterruptedException {
    return launch(overrides, true);
  }

  private LaunchResult launch(Map<String, String> overrides, boolean useEntrypoint)
      throws IOException, InterruptedException {
    var log = Files.createTempFile(work, "launch", ".log");
    var javaBin = Path.of(System.getProperty("java.home"), "bin");
    var command =
        useEntrypoint
            ? List.of("bash", "-p", entrypoint.toString(), "two words")
            : List.of(
                javaBin.resolve("java").toString(),
                "-Dloader.path=BOOT-INF/classes,BOOT-INF/lib," + plugins,
                "-cp",
                appJar.toString(),
                PropertiesLauncher.class.getName(),
                "two words");
    var builder =
        new ProcessBuilder(command)
            .directory(work.toFile())
            .redirectErrorStream(true)
            .redirectOutput(log.toFile());
    var environment = builder.environment();
    JVM_OPTION_VARIABLES.forEach(environment::remove);
    environment.keySet().removeIf(key -> key.matches("LOADER_.*|loader[._].*"));
    environment.put("PATH", javaBin + ":/usr/bin:/bin");
    environment.put("OPENCOP_PLUGIN_DIR", plugins.toString());
    environment.putAll(overrides);

    var process = builder.start();
    awaitLauncher(process, 30);
    return new LaunchResult(process.exitValue(), Files.readString(log));
  }

  private static void awaitLauncher(Process process, int timeoutSeconds)
      throws InterruptedException {
    try {
      assertThat(process.waitFor(timeoutSeconds, TimeUnit.SECONDS))
          .as("launcher finished")
          .isTrue();
    } catch (InterruptedException interrupted) {
      try {
        cancelLauncher(process, interrupted);
      } finally {
        Thread.currentThread().interrupt();
      }
      throw interrupted;
    } catch (AssertionError failure) {
      cancelLauncher(process, failure);
      throw failure;
    }
  }

  private static void cancelLauncher(Process process, Throwable failure) {
    try {
      if (!process.destroyForcibly().waitFor(5, TimeUnit.SECONDS)) {
        failure.addSuppressed(
            new AssertionError("launcher exit could not be confirmed after cancellation"));
      }
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      failure.addSuppressed(interrupted);
    } catch (RuntimeException cancellationFailure) {
      failure.addSuppressed(cancellationFailure);
    }
  }

  private record LaunchResult(int status, String output) {
    void assertStatus(int expected) {
      assertThat(status).as("launcher output:%n%s", output).isEqualTo(expected);
    }
  }

  @Configuration(proxyBeanMethods = false)
  @EnableIntegrationCapabilities(
      supported = IntegrationCapability.GEOCODING,
      rejected = {
        IntegrationCapability.CONNECTION_SCHEMA,
        IntegrationCapability.INGRESS_MAPPING,
        IntegrationCapability.EGRESS_MAPPING,
        IntegrationCapability.CONNECTION_BEHAVIOR,
        IntegrationCapability.CONNECTION_INPUT,
        IntegrationCapability.CONNECTION_MAPPING,
        IntegrationCapability.CONNECTION_SETTINGS,
        IntegrationCapability.CONNECTION_EXTENSION
      })
  @Import(GeocoderRegistryConfiguration.class)
  public static class ReportingHost {
    static void main(String[] args) {
      try (var context = new AnnotationConfigApplicationContext(ReportingHost.class)) {
        if (!context
            .getBean(GeocoderRegistry.class)
            .all()
            .equals(List.of(context.getBean(EXTERNAL_GEOCODER_BEAN)))) {
          throw new IllegalStateException("Expected one external geocoder in the registry");
        }
      }
    }
  }

  @Configuration(proxyBeanMethods = false)
  static class ExternalGeocoderConfiguration {
    @Bean(EXTERNAL_GEOCODER_BEAN)
    ForwardGeocoding packagedExternalGeocoder(NativeIntegration nativeIntegration) {
      return new ExternalGeocoder(nativeIntegration);
    }
  }

  record ExternalGeocoder(NativeIntegration integration) implements ForwardGeocoding {
    @Override
    public UUID id() {
      return UUID.fromString("9f9f8136-4e23-4de7-b0da-5e73bc93fbfc");
    }

    @Override
    public GeocoderDescriptor descriptor() {
      return new GeocoderDescriptor(id(), "External fixture geocoder", "Packaged startup fixture");
    }

    @Override
    public GeocodingAnswer search(GeocodingSearchQuery query) {
      return new GeocodingAnswer(List.of());
    }
  }

  public static class Host {
    static void main(String[] args) throws IOException {
      System.out.println(
          "HOST:"
              + System.getProperty("trace.fixture")
              + ":"
              + args[0]
              + ":"
              + marker(COLLIDING_RESOURCE));
      System.out.println("libraryResource=" + marker(LIBRARY_RESOURCE));
      System.out.println(
          "hostCollision="
              + HostCollision.class.getProtectionDomain().getCodeSource().getLocation());
      System.out.println(
          "libraryCollision="
              + LibraryCollision.class.getProtectionDomain().getCodeSource().getLocation());
      if (Host.class.getResource("/" + EXTERNAL_RESOURCE) != null) {
        System.out.println("externalResource=" + marker(EXTERNAL_RESOURCE));
        System.out.println("competingArchiveResource=" + marker(COMPETING_ARCHIVE_RESOURCE));
        System.out.println("nestedZipResource=" + marker(NESTED_ZIP_RESOURCE));
        System.out.println(
            "externalOnly="
                + ExternalOnly.class.getProtectionDomain().getCodeSource().getLocation());
      }
    }

    private static char marker(String name) throws IOException {
      try (var marker = Objects.requireNonNull(Host.class.getResourceAsStream("/" + name))) {
        return (char) marker.read();
      }
    }
  }

  static class HostCollision {}

  static class LibraryCollision {}

  static class ExternalOnly {}

  public static class Alternate {
    static void main(String[] args) {
      System.out.println("ALTERNATE");
    }
  }
}
