// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.config;

import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.technical.gateway.db.connection.JdbcConnectionWriteGuard;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Holds a connection for the Processor's writes to it, its group memberships and the connection
 * tasks mappers ask for, as every host writer does.
 */
@Configuration
public class ConnectionWriteGuardConfig {

  @Bean
  ConnectionWriteGuard connectionWriteGuard(JdbcTemplate jdbcTemplate) {
    return new JdbcConnectionWriteGuard(jdbcTemplate);
  }
}
