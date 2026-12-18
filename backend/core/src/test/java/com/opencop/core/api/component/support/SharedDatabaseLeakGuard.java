// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.support;

import static org.junit.jupiter.api.Assertions.fail;

import com.opencop.core.sdk.component.database.AbstractDatabaseIT;
import java.util.Objects;
import org.jspecify.annotations.NonNull;
import org.junit.jupiter.api.extension.AfterEachCallback;
import org.junit.jupiter.api.extension.ExtensionContext;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.util.ClassUtils;

/**
 * Fails a test that leaves connections or integration-owned mappers in the shared component test
 * database, then deletes them so the failure stays with that test.
 *
 * <p>Every class extending {@link AbstractDatabaseIT} in one test JVM shares one database, and the
 * class order differs between machines. Leftover connections and mappers owned by an integration
 * block any later class that empties the integration catalog, so a leak would otherwise surface as
 * a foreign-key failure in some other class, and only in some orders.
 *
 * <p>The check runs after each test, after the class's own {@code @AfterEach} methods, rather than
 * once per class: a failure raised after a class finishes is reported as a flake when CI reruns
 * failing tests, because the class's tests pass on the rerun. A leaking test leaks again when it is
 * rerun, so its failure stands.
 *
 * <p>It blames the test that is running when the rows are first seen, so it relies on tests running
 * one at a time and on rows being written by the test itself rather than by background work.
 *
 * <p>Registered for every Core test class through JUnit extension autodetection: see {@code
 * junit-platform.properties} and {@code META-INF/services} in the test resources.
 */
public final class SharedDatabaseLeakGuard implements AfterEachCallback {

  private static final String COUNT_LEFTOVERS =
      """
      SELECT (SELECT count(*) FROM profiles.data_source) AS connections,
             (SELECT count(*) FROM profiles.mapper WHERE integration_id IS NOT NULL) AS mappers
      """;

  @Override
  public void afterEach(@NonNull ExtensionContext context) {
    if (!usesSharedDatabase(context)) {
      return;
    }
    var jdbc = new JdbcTemplate(AbstractDatabaseIT.sharedDatabase());
    Leftovers leftovers = countLeftovers(jdbc);
    if (leftovers.none()) {
      return;
    }
    String leak =
        """
        %s left %d connection(s) and %d integration-owned mapper(s) in the shared test database. \
        A later class that empties the integration catalog fails on them in some class orders. \
        Call reset() on your ConnectionFixtures instance after each test."""
            .formatted(testName(context), leftovers.connections(), leftovers.integrationMappers());
    try {
      deleteLeftovers(jdbc);
    } catch (DataAccessException e) {
      fail(leak + " Deleting them also failed, so later tests may fail on them too.", e);
    }
    fail(leak + " They have been deleted so the next test starts clean.");
  }

  /** True for a test in a class extending {@link AbstractDatabaseIT}, or nested inside one. */
  private static boolean usesSharedDatabase(ExtensionContext context) {
    return context.getRequiredTestInstances().getAllInstances().stream()
        .anyMatch(AbstractDatabaseIT.class::isInstance);
  }

  private static Leftovers countLeftovers(JdbcTemplate jdbc) {
    return Objects.requireNonNull(
        jdbc.queryForObject(
            COUNT_LEFTOVERS,
            (row, _) -> new Leftovers(row.getLong("connections"), row.getLong("mappers"))));
  }

  /**
   * The test's class, including any enclosing class, and its method, plus the invocation for a
   * parameterized or repeated test.
   */
  private static String testName(ExtensionContext context) {
    String method = context.getRequiredTestMethod().getName();
    String name = ClassUtils.getShortName(context.getRequiredTestClass()) + "." + method;
    String displayName = context.getDisplayName();
    return displayName.equals(method + "()") ? name : name + " " + displayName;
  }

  private static void deleteLeftovers(JdbcTemplate jdbc) {
    // Connections reference mappers, and each mapper version references its mapper. A new
    // non-cascading reference to either table would make these deletes fail.
    jdbc.update("DELETE FROM profiles.data_source");
    jdbc.update(
        """
        DELETE FROM profiles.data_mapper
         WHERE id IN (SELECT id FROM profiles.mapper WHERE integration_id IS NOT NULL)
        """);
    jdbc.update("DELETE FROM profiles.mapper WHERE integration_id IS NOT NULL");
  }

  private record Leftovers(long connections, long integrationMappers) {
    boolean none() {
      return connections == 0 && integrationMappers == 0;
    }
  }
}
