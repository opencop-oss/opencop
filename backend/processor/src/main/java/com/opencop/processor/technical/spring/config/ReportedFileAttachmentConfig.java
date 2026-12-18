// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.config;

import com.opencop.core.sdk.ports.gateway.media.EventAttachmentRepository;
import com.opencop.core.sdk.ports.gateway.media.KeptMediaFiles;
import com.opencop.processor.business.usecase.event.ReportedAttachmentRules;
import com.opencop.processor.business.usecase.event.ReportedFileAttachments;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;

/**
 * Links the files a source keeps to its objects, as a capability of its integration attached them.
 */
@Configuration
@Import(ReportedAttachmentRulesConfig.class)
public class ReportedFileAttachmentConfig {

  @Bean
  ReportedFileAttachments reportedFileAttachments(
      ReportedAttachmentRules reportedAttachmentRules,
      KeptMediaFiles keptMediaFiles,
      EventAttachmentRepository eventAttachmentRepository) {
    return new ReportedFileAttachments(
        reportedAttachmentRules, keptMediaFiles, eventAttachmentRepository);
  }
}
