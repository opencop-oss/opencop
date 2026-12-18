// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.config;

import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.technical.gateway.db.task.ConnectionTaskPayloads;
import com.opencop.core.sdk.technical.gateway.db.task.JdbcConnectionTaskStore;
import com.opencop.processor.business.usecase.task.ConnectionTaskRecorder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/** Stores the connection tasks mappers ask for, through the host's shared task dispatcher. */
@Configuration
public class ConnectionTaskConfig {

  @Bean
  ConnectionTaskRecorder connectionTaskRecorder(
      JdbcTemplate jdbcTemplate,
      ConnectionWriteGuard connectionWriteGuard,
      ObjectMapper objectMapper,
      PlatformTransactionManager transactionManager) {
    return new ConnectionTaskRecorder(
        new ConnectionTaskDispatcher(
            new JdbcConnectionTaskStore(
                jdbcTemplate,
                connectionWriteGuard,
                new ConnectionTaskPayloads(objectMapper),
                new TransactionTemplate(transactionManager))));
  }
}
