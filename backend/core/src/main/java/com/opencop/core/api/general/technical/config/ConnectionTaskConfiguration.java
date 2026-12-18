// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.config;

import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.connection.task.ConnectionTaskStore;
import com.opencop.core.sdk.technical.gateway.db.task.ConnectionTaskPayloads;
import com.opencop.core.sdk.technical.gateway.db.task.JdbcConnectionTaskStore;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/**
 * Wires the connection tasks Core keeps: those integrations' extensions dispatch, and those a
 * connection's archive deletes.
 */
@Configuration(proxyBeanMethods = false)
public class ConnectionTaskConfiguration {

  @Bean
  ConnectionTaskStore connectionTaskStore(
      JdbcTemplate jdbcTemplate,
      ConnectionWriteGuard connectionWriteGuard,
      ObjectMapper objectMapper,
      PlatformTransactionManager transactionManager) {
    return new JdbcConnectionTaskStore(
        jdbcTemplate,
        connectionWriteGuard,
        new ConnectionTaskPayloads(objectMapper),
        new TransactionTemplate(transactionManager));
  }

  @Bean
  ConnectionTaskDispatcher connectionTaskDispatcher(ConnectionTaskStore connectionTaskStore) {
    return new ConnectionTaskDispatcher(connectionTaskStore);
  }
}
