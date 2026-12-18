// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.usecase.source;

import com.opencop.core.sdk.model.connect.ConnectInstanceInfo;
import java.util.List;

/** Starts every enabled data source on its assigned Connect worker. */
public interface DataSourceAutoStart {

  /** Resolves the route-fresh Connect workers itself, then starts every enabled data source. */
  AutoStartResult autoStartEnabledDataSources();

  /**
   * Starts every enabled data source using Connect workers the caller already resolved as
   * route-fresh; {@code null} resolves them here.
   */
  AutoStartResult autoStartEnabledDataSources(
      List<ConnectInstanceInfo> preResolvedRoutableInstances);
}
