// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.config;

import com.opencop.processor.business.usecase.livemap.OrphanHider;
import com.opencop.processor.ports.gateway.livemap.OrphanedObjectReader;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Takes off the live map the objects a raw batch's records asked to hide that the batch left
 * orphaned.
 */
@Configuration
public class OrphanHideConfig {

  @Bean
  OrphanHider orphanHider(OrphanedObjectReader orphanedObjectReader, Clock clock) {
    return new OrphanHider(orphanedObjectReader, clock);
  }
}
