// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.connection;

import com.opencop.core.sdk.model.nudge.Nudge;
import com.opencop.core.sdk.ports.gateway.connection.NudgePublisher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.ObjectMapper;

/**
 * Sends nudges through Postgres LISTEN/NOTIFY, the nudge as JSON on its channel. The NOTIFY joins
 * the caller's transaction when there is one, which Postgres delivers only once it commits, and
 * drops when it rolls back; without one, it is delivered at once. A NOTIFY that fails is logged,
 * but within a transaction it aborts the transaction, as any failed statement does.
 */
public final class PostgresNudgePublisher implements NudgePublisher {

  private static final String NOTIFY = "SELECT pg_notify(?, ?)";

  private static final Logger log = LoggerFactory.getLogger(PostgresNudgePublisher.class);

  private final JdbcTemplate jdbc;
  private final ObjectMapper mapper;

  public PostgresNudgePublisher(JdbcTemplate jdbc, ObjectMapper mapper) {
    this.jdbc = jdbc;
    this.mapper = mapper;
  }

  @Override
  public void publish(Nudge nudge) {
    try {
      // pg_notify returns PostgreSQL void; the one row the SELECT produces is ignored.
      jdbc.queryForList(NOTIFY, nudge.channel(), mapper.writeValueAsString(nudge));
      log.debug("Sent nudge {}", nudge);
    } catch (RuntimeException e) {
      log.warn("Failed to send nudge {}: {}", nudge, e.getMessage(), e);
    }
  }
}
