// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.repository.Repository;

/** The extension records Connect lends on-connect actions, read apart from their sources. */
public interface DesiredExtensionRecordJpaRepository
    extends Repository<DesiredExtensionRecordEntity, DesiredExtensionRecordEntity.Key> {

  /** The sources' records of these extensions, in the order actions are lent them. */
  List<DesiredExtensionRecordEntity>
      findBySourceIdInAndExtensionIdInOrderBySourceIdAscExtensionIdAscCollectionAscRecordKeyAsc(
          Collection<UUID> sourceIds, Collection<String> extensionIds);
}
