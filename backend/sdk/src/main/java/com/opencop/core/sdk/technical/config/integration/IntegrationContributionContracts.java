// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.config.integration;

import com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability;
import com.opencop.core.sdk.business.model.integration.capability.IntegrationCapabilityCatalog;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * The capability catalog's contribution interfaces, and how the startup source reports describe a
 * class's code source. Shared by {@link IntegrationContributionDefinitionReporter} and {@link
 * IntegrationContributionInstanceReporter}; holds no state beyond the immutable catalog view.
 *
 * <p>The code source belongs to the selected class. It can identify a bundled archive entry such as
 * {@code BOOT-INF/lib/<plugin>.jar} or an external JAR. Inherited methods may come from classes
 * loaded elsewhere. If a code source is unavailable, the report says {@value #UNKNOWN}.
 */
final class IntegrationContributionContracts {

  static final String UNKNOWN = "unknown";
  private static final Pattern LOG_CONTROLS = Pattern.compile("[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}]");
  private static final Pattern LOG_FIELD_DELIMITERS =
      Pattern.compile("[\\s\"\\\\]", Pattern.UNICODE_CHARACTER_CLASS);
  private static final Pattern LOG_LIST_DELIMITERS = Pattern.compile("[,\\[\\]]");

  /** One contribution interface and the capability that owns it in the standard catalog. */
  record Contract(IntegrationCapability capability, Class<?> type) {

    String describe() {
      return capability.name() + "(" + type.getSimpleName() + ")";
    }
  }

  static final List<Contract> ALL = catalogContracts();

  private IntegrationContributionContracts() {}

  /** Every contract {@code matches} accepts, in catalog order. */
  static List<Contract> matching(Predicate<Class<?>> matches) {
    return ALL.stream().filter(contract -> matches.test(contract.type())).toList();
  }

  static String describe(List<Contract> contracts) {
    return contracts.stream().map(Contract::describe).collect(Collectors.joining(","));
  }

  /** Keeps log field values on one line and removes terminal and formatting controls. */
  static String logValue(String value) {
    return LOG_CONTROLS.matcher(value).replaceAll("?");
  }

  static String logField(String value) {
    return renderLogField(value, false);
  }

  static String logListEntry(String value) {
    return renderLogField(value, true);
  }

  private static String renderLogField(String value, boolean listEntry) {
    var sanitized = logValue(value);
    if (sanitized.isEmpty()
        || LOG_FIELD_DELIMITERS.matcher(sanitized).find()
        || (listEntry && LOG_LIST_DELIMITERS.matcher(sanitized).find())) {
      return "\"" + sanitized.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }
    return sanitized;
  }

  /** Where {@code type} was loaded from, without initializing it or running any of its code. */
  static String codeSource(Class<?> type) {
    var domain = type.getProtectionDomain();
    var source = domain == null ? null : domain.getCodeSource();
    var location = source == null ? null : source.getLocation();
    return location == null ? UNKNOWN : location.toString();
  }

  private static List<Contract> catalogContracts() {
    var catalog = IntegrationCapabilityCatalog.standard();
    var contracts = new ArrayList<Contract>();
    for (var capability : IntegrationCapability.values()) {
      for (var type : catalog.contractFor(capability).contributionInterfaces()) {
        contracts.add(new Contract(capability, type));
      }
    }
    contracts.sort(
        Comparator.comparing((Contract contract) -> contract.capability().ordinal())
            .thenComparing(contract -> contract.type().getName()));
    return List.copyOf(contracts);
  }
}
