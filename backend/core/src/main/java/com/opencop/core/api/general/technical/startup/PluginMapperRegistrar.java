// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.startup;

import com.opencop.core.api.general.ports.usecase.profile.mapping.PluginMapperCatalogReconciliation;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;

/** Registers the mappers integrations contribute during every Core's ordered startup. */
public final class PluginMapperRegistrar implements ApplicationRunner, Ordered {

  private final PluginMapperCatalogReconciliation usecase;

  public PluginMapperRegistrar(PluginMapperCatalogReconciliation usecase) {
    this.usecase = usecase;
  }

  @Override
  public int getOrder() {
    return StartupOrder.MAPPER_REGISTRATION;
  }

  @Override
  public void run(ApplicationArguments args) {
    usecase.reconcile();
  }
}
