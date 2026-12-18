// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.integration.benchmark.plugin;

import com.opencop.core.sdk.business.model.integration.mapping.ingress.IntegrationIngressMappers;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Registers the benchmark integration's ingress mapper, as a plugin registers its own. */
@Configuration(proxyBeanMethods = false)
public class BenchmarkIngressMappingConfiguration {

  @Bean
  IntegrationIngressMappers benchmarkIngressMappers() {
    return new IntegrationIngressMappers(
        new BenchmarkIntegration(), List.of(new BenchmarkIngressMapper()));
  }
}
