// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.integration.benchmark.plugin;

import com.opencop.core.sdk.business.model.integration.Integration;
import java.util.UUID;

/** A stand-in integration whose only purpose is to feed the ingest benchmark. */
public record BenchmarkIntegration() implements Integration {

  public static final UUID ID = UUID.fromString("00000000-0000-4000-8000-00000000be10");

  @Override
  public UUID id() {
    return ID;
  }

  @Override
  public String name() {
    return "Benchmark";
  }

  @Override
  public String description() {
    return "Feeds the ingest benchmark with objects and Group Changes.";
  }
}
