// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.observability.byod;

import com.opencop.core.api.general.ports.gateway.byod.ByodReconciliationObservation;
import com.opencop.core.api.general.ports.gateway.repository.DataSourceRepository;
import com.opencop.core.sdk.model.datasource.KafkaDataSource;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class MicrometerByodReconciliationObservation implements ByodReconciliationObservation {

  public static final String STATE_CHECKS_TOTAL = "opencop_byod_reconciliation_state_checks_total";

  private static final Logger log =
      LoggerFactory.getLogger(MicrometerByodReconciliationObservation.class);
  private static final String RESULT_TAG = "result";

  private final DataSourceRepository dataSourceRepository;
  private final MeterRegistry meterRegistry;
  private final AtomicBoolean failureWarningEmitted = new AtomicBoolean();

  public MicrometerByodReconciliationObservation(
      DataSourceRepository dataSourceRepository, MeterRegistry meterRegistry) {
    this.dataSourceRepository = dataSourceRepository;
    this.meterRegistry = meterRegistry;
  }

  @Override
  public void observe(KafkaDataSource snapshot) {
    Result result;
    try {
      var currentSource = dataSourceRepository.findById(snapshot.id());
      result =
          currentSource
              .map(
                  current ->
                      current.enabled() == snapshot.enabled() ? Result.UNCHANGED : Result.CHANGED)
              .orElse(Result.MISSING);
    } catch (RuntimeException exception) {
      warnFailureOnce(exception);
      result = Result.CHECK_FAILED;
    }

    try {
      meterRegistry.counter(STATE_CHECKS_TOTAL, RESULT_TAG, result.tagValue).increment();
    } catch (RuntimeException exception) {
      warnFailureOnce(exception);
    }
  }

  private void warnFailureOnce(RuntimeException exception) {
    try {
      if (failureWarningEmitted.compareAndSet(false, true)) {
        log.warn(
            "BYOD_OBSERVATION_FAILED exception_class={}", exception.getClass().getSimpleName());
      }
    } catch (RuntimeException _) {
      // Observation logging must not alter reconciliation either.
    }
  }

  private enum Result {
    UNCHANGED("unchanged"),
    CHANGED("changed"),
    MISSING("missing"),
    CHECK_FAILED("check_failed");

    private final String tagValue;

    Result(String tagValue) {
      this.tagValue = tagValue;
    }
  }
}
