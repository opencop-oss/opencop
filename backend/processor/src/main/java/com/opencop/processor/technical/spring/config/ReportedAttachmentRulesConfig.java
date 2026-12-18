// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.config;

import com.opencop.core.sdk.model.media.EventAttachmentLimit;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.processor.business.usecase.event.ReportedAttachmentRules;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The rules every attachment a capability reports follows, a URL or a file, imported by each
 * configuration that attaches them.
 */
@Configuration
public class ReportedAttachmentRulesConfig {

  @Bean
  ReportedAttachmentRules reportedAttachmentRules(
      ConnectionWriteGuard connectionWriteGuard,
      @Value(EventAttachmentLimit.MAX_PER_EVENT) int maxAttachmentsPerEvent) {
    return new ReportedAttachmentRules(connectionWriteGuard, maxAttachmentsPerEvent);
  }
}
