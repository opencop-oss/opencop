// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.config;

import com.opencop.core.sdk.ports.gateway.media.ImportIcons;
import com.opencop.core.sdk.ports.gateway.media.KeptMediaFiles;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import com.opencop.core.sdk.technical.gateway.media.ZipImportIcons;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Reads the icons an imported archive bundles, and keeps those its features name as its layer's or
 * source's.
 */
@Configuration
public class ImportIconConfig {

  @Bean
  ImportIcons importIcons(
      KeptMediaFiles keptMediaFiles,
      JdbcTemplate jdbcTemplate,
      PlatformTransactionManager transactionManager,
      MediaStore mediaStore) {
    return new ZipImportIcons(
        keptMediaFiles, jdbcTemplate, new TransactionTemplate(transactionManager), mediaStore);
  }
}
