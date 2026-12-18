// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.iam;

import com.opencop.core.sdk.technical.gateway.db.iam.LayerRole;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

public interface LayerAccessRepository extends AccessRepository<LayerRole> {

  /**
   * The user's effective role on each of the layers, in one statement: layers the user cannot reach
   * are absent.
   */
  Map<UUID, LayerRole> userRoles(UUID userId, Set<UUID> layerIds);
}
