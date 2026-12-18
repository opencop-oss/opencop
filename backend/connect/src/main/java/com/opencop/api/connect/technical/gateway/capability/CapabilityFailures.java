// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.capability;

import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Returned;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Stopped;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Threw;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.TimedOut;
import java.time.Duration;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeoutException;
import org.slf4j.Logger;

/**
 * Logs how calls into capabilities end, remembering which are failing, per connection, across its
 * connectors and calls. A capability that fails the same way again, with the same exception type
 * whatever its message, logs its stack trace once, then one line per call with the message, and
 * logs once when it succeeds again; a timeout counts as failing too. A connection that stops
 * running here is forgotten.
 */
public final class CapabilityFailures {

  private final Logger log;
  private final Map<Failing, Class<? extends Throwable>> failing = new ConcurrentHashMap<>();

  /**
   * @param log the logger of the runtime calling the capabilities, so filters set on it keep
   *     matching their failures
   */
  public CapabilityFailures(Logger log) {
    this.log = Objects.requireNonNull(log, "log");
  }

  /**
   * Logs how one call ended.
   *
   * @param name the capability's name, which tells its failures apart on the connection
   * @param call the call as the log names it, such as {@code on-connect action fetch}
   */
  public void report(UUID sourceId, String name, String call, InvocationOutcome outcome) {
    var key = new Failing(sourceId, name);
    switch (outcome) {
      case Returned _ -> succeeded(key, call);
      case Threw(var cause) -> failed(key, call, cause);
      case TimedOut(var limit, var ignoredInterruption) ->
          timedOut(key, call, limit, ignoredInterruption);
      case Stopped(var ignoredInterruption) -> stopped(key, call, ignoredInterruption);
    }
  }

  /**
   * Forgets that the capability was failing on the connection, logging nothing: for a caller that
   * logs each success itself, which no earlier failure of another call should qualify.
   */
  public void clear(UUID sourceId, String name) {
    failing.remove(new Failing(sourceId, name));
  }

  public void forget(UUID sourceId) {
    failing.keySet().removeIf(key -> key.sourceId().equals(sourceId));
  }

  private void failed(Failing key, String call, Throwable cause) {
    var previous = failing.put(key, cause.getClass());
    if (cause.getClass().equals(previous)) {
      log.warn("Connection {} {} failed again: {}", key.sourceId(), call, cause.toString());
    } else {
      log.warn("Connection {} {} failed", key.sourceId(), call, cause);
    }
  }

  /** A stack trace would say nothing: the call was interrupted where it waited. */
  private void timedOut(Failing key, String call, Duration limit, boolean ignoredInterruption) {
    failing.put(key, TimeoutException.class);
    if (ignoredInterruption) {
      log.warn(
          "Connection {} {} timed out after {} and ignored its interruption; it can no longer act"
              + " through the host",
          key.sourceId(),
          call,
          limit);
    } else {
      log.warn("Connection {} {} timed out after {}", key.sourceId(), call, limit);
    }
  }

  /** Only the host stops a call, so it neither fails nor succeeds. */
  private void stopped(Failing key, String call, boolean ignoredInterruption) {
    if (ignoredInterruption) {
      log.warn(
          "Connection {} {} ignored being stopped; it can no longer act through the host",
          key.sourceId(),
          call);
    } else {
      log.debug("Connection {} {} was stopped", key.sourceId(), call);
    }
  }

  private void succeeded(Failing key, String call) {
    if (failing.remove(key) != null) {
      log.info("Connection {} {} succeeded again", key.sourceId(), call);
    } else {
      log.debug("Connection {} {} succeeded", key.sourceId(), call);
    }
  }

  private record Failing(UUID sourceId, String name) {}
}
