// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.config;

import com.opencop.core.sdk.ports.gateway.geo.LatestFeatureReader;
import com.opencop.core.sdk.technical.gateway.db.geo.JdbcLatestFeatureReader;
import com.opencop.processor.business.usecase.dataimport.ImportRecorder;
import com.opencop.processor.business.usecase.event.RawBatchRecorder;
import com.opencop.processor.business.usecase.event.ReportedFileAttachments;
import com.opencop.processor.business.usecase.objectgroup.GroupChangeRecorder;
import com.opencop.processor.ports.gateway.dataimport.ImportRecordStore;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Records which objects each import of a source produced, and hides or forgets an import. */
@Configuration
public class ImportRecordConfig {

  @Bean
  LatestFeatureReader latestFeatureReader(NamedParameterJdbcTemplate namedParameterJdbcTemplate) {
    return new JdbcLatestFeatureReader(namedParameterJdbcTemplate);
  }

  @Bean
  ImportRecorder importRecorder(
      ImportRecordStore importRecordStore, LatestFeatureReader latestFeatureReader, Clock clock) {
    return new ImportRecorder(importRecordStore, latestFeatureReader, clock);
  }

  /** Records a raw batch's imports with its memberships and attached files, in one transaction. */
  @Bean
  RawBatchRecorder rawBatchRecorder(
      PlatformTransactionManager transactionManager,
      GroupChangeRecorder groupChangeRecorder,
      ReportedFileAttachments reportedFileAttachments) {
    return new RawBatchRecorder(
        new TransactionTemplate(transactionManager), groupChangeRecorder, reportedFileAttachments);
  }
}
