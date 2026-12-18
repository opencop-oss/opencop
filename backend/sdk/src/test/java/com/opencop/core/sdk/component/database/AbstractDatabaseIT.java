// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.component.database;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.sql.SQLException;
import javax.sql.DataSource;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

public abstract class AbstractDatabaseIT {

  private static final String DRIVER = "org.postgresql.Driver";
  private static final String USERNAME = "postgres";
  private static final String PASSWORD = "postgres";

  private static final EmbeddedPostgres POSTGRES = startEmbeddedPostgres();

  @DynamicPropertySource
  static void registerDatabaseProperties(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", AbstractDatabaseIT::jdbcUrl);
    registry.add("spring.datasource.username", () -> USERNAME);
    registry.add("spring.datasource.password", () -> PASSWORD);
    registry.add("spring.datasource.driver-class-name", () -> DRIVER);
    registry.add("opencop.db.driver", () -> DRIVER);
  }

  /**
   * The database that every class extending this one shares within a test JVM, in the unit and the
   * component phase alike, for test infrastructure that checks what one class leaves behind for the
   * next. Each call returns a new, unpooled data source, so every query opens its own connection.
   * Calling it starts the embedded database if no test has started it yet.
   */
  public static DataSource sharedDatabase() {
    return POSTGRES.getPostgresDatabase();
  }

  private static EmbeddedPostgres startEmbeddedPostgres() {
    try {
      return EmbeddedPostgres.builder().start();
    } catch (IOException e) {
      throw new IllegalStateException("Failed to start embedded PostgreSQL for component tests", e);
    }
  }

  private static String jdbcUrl() {
    try (var connection = POSTGRES.getPostgresDatabase().getConnection()) {
      return connection.getMetaData().getURL();
    } catch (SQLException e) {
      throw new IllegalStateException("Failed to determine embedded PostgreSQL JDBC URL", e);
    }
  }
}
