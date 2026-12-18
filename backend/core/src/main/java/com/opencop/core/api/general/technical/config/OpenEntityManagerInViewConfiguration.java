// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.orm.jpa.support.OpenEntityManagerInViewInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Keeps one EntityManager open per web request, as Spring Boot's open-in-view does, except for
 * connection extension calls. An open EntityManager holds the database connection its request first
 * used until the response ends, and an extension can stream a download for minutes: it would hold
 * one of the pool's few connections throughout. Extension calls read and write through
 * transactions, which release their connection as they end.
 *
 * <p>Declaring the interceptor here makes Spring Boot's own open-in-view stand back.
 */
@Configuration(proxyBeanMethods = false)
public class OpenEntityManagerInViewConfiguration {

  /** Every connection extension call: the operations integrations add under a connection. */
  static final String EXTENSION_CALLS = "/v1/connections/*/extensions/**";

  @Bean
  OpenEntityManagerInViewInterceptor openEntityManagerInViewInterceptor() {
    return new OpenEntityManagerInViewInterceptor();
  }

  @Bean
  WebMvcConfigurer openEntityManagerInViewOutsideExtensionCalls(
      OpenEntityManagerInViewInterceptor interceptor) {
    return new WebMvcConfigurer() {
      @Override
      public void addInterceptors(InterceptorRegistry registry) {
        registry.addWebRequestInterceptor(interceptor).excludePathPatterns(EXTENSION_CALLS);
      }
    };
  }
}
