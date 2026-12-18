// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.usecase.profile.mapping;

/** Reconciles the persisted mapper catalog with the plugin mappers this Core was built with. */
public interface PluginMapperCatalogReconciliation {

  void reconcile();
}
