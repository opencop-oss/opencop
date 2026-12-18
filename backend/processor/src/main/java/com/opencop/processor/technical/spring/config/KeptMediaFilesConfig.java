// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.config;

import com.opencop.core.sdk.ports.gateway.media.KeptMediaFiles;
import com.opencop.core.sdk.technical.gateway.media.JdbcKeptMediaFiles;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

/** The media rows of files kept by their content, which imported icons and attached files share. */
@Configuration
public class KeptMediaFilesConfig {

  @Bean
  KeptMediaFiles keptMediaFiles(JdbcTemplate jdbcTemplate) {
    return new JdbcKeptMediaFiles(jdbcTemplate);
  }
}
