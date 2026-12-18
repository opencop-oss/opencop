// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.usecase.source;

/** Outcome counts of one auto-start pass over the enabled data sources. */
public record AutoStartResult(int successCount, int failCount, int totalEnabled) {}
