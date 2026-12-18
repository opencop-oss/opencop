// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.connection;

import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.model.nudge.SocketReconciliationNudge;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.ObjectMapper;

class PostgresNudgePublisherTest {

  private static final String EXTENSION_ID = "sync";

  private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
  private final ObjectMapper objectMapper = new ObjectMapper();
  private final PostgresNudgePublisher publisher = new PostgresNudgePublisher(jdbc, objectMapper);

  @Test
  void aNudgeIsSentAsJsonOnItsChannel() {
    var nudge = SocketReconciliationNudge.recordsChanged(EXTENSION_ID);

    publisher.publish(nudge);

    verify(jdbc)
        .queryForList(
            "SELECT pg_notify(?, ?)",
            SocketReconciliationNudge.CHANNEL,
            objectMapper.writeValueAsString(nudge));
  }

  /** Connect also polls, so a nudge that cannot be sent only delays what it announces. */
  @Test
  void aNudgeThatCannotBeSentIsLoggedNotThrown() {
    when(jdbc.queryForList(anyString(), any(Object[].class)))
        .thenThrow(new DataAccessResourceFailureException("database unreachable"));

    assertThatNoException()
        .isThrownBy(() -> publisher.publish(SocketReconciliationNudge.current()));
  }
}
