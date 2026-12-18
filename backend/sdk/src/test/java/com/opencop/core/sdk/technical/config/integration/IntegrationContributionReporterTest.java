// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.config.integration;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.business.model.integration.Integration;
import com.opencop.core.sdk.integration.builtin.business.model.NativeIntegration;
import com.opencop.core.sdk.integration.nominatim.business.model.NominatimIntegration;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Named;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.aop.TargetClassAware;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

@ExtendWith(OutputCaptureExtension.class)
class IntegrationContributionReporterTest {
  @ParameterizedTest(name = "{0}")
  @MethodSource("logFieldCases")
  void logField_rendersExactFieldText(String value, String expected) {
    assertThat(IntegrationContributionContracts.logField(value)).isEqualTo(expected);
  }

  private static Stream<Arguments> logFieldCases() {
    return Stream.of(
        Arguments.of(Named.of("empty string", ""), "\"\""),
        Arguments.of(Named.of("NBSP (U+00A0)", "non\u00A0breaking"), "\"non\u00A0breaking\""),
        Arguments.of(Named.of("double quote", "a\"b"), "\"a\\\"b\""),
        Arguments.of(Named.of("backslash", "a\\b"), "\"a\\\\b\""),
        Arguments.of(Named.of("plain token", "plain-token"), "plain-token"));
  }

  @Test
  void instanceCallback_returnsTheOriginalObjectForFollowingProcessors() {
    var reporter = new IntegrationContributionInstanceReporter();
    var integration = new NativeIntegration();
    var unrelatedBean = new Object();

    assertThat(reporter.postProcessAfterInitialization(integration, "integration"))
        .isSameAs(integration);
    assertThat(reporter.postProcessAfterInitialization(unrelatedBean, "unrelated"))
        .isSameAs(unrelatedBean);
  }

  @Test
  void plainTargetClassAwareContribution_doesNotControlItsImplementationSource(
      CapturedOutput output) {
    var contribution = new PlainTargetClassAware();
    var reporter = new IntegrationContributionInstanceReporter();

    assertThat(reporter.postProcessAfterInitialization(contribution, "plain"))
        .isSameAs(contribution);

    assertThat(contribution.typeQueries).isZero();
    assertThat(output.getOut())
        .contains(
            "bean=plain capabilities=INTEGRATION_IDENTITY(Integration) implementation="
                + PlainTargetClassAware.class.getName()
                + " implementationSource="
                + PlainTargetClassAware.class.getProtectionDomain().getCodeSource().getLocation())
        .doesNotContain(" proxy=");
  }

  @Test
  void ordinaryDollarNamedSubclass_reportsItsActualClass(CapturedOutput output) {
    var contribution = new Ordinary$$Integration();

    assertThat(
            new IntegrationContributionInstanceReporter()
                .postProcessAfterInitialization(contribution, "dollarNamed"))
        .isSameAs(contribution);

    assertThat(output.getOut())
        .contains(
            "bean=dollarNamed capabilities=INTEGRATION_IDENTITY(Integration) implementation="
                + Ordinary$$Integration.class.getName()
                + " implementationSource="
                + Ordinary$$Integration.class.getProtectionDomain().getCodeSource().getLocation())
        .doesNotContain(" proxy=");
  }

  static final class Ordinary$$Integration extends PlainTargetClassAware {}

  static class PlainTargetClassAware implements Integration, TargetClassAware {
    private int typeQueries;

    @Override
    public Class<?> getTargetClass() {
      typeQueries++;
      return NominatimIntegration.class;
    }

    @Override
    public UUID id() {
      throw new AssertionError("reporting must not call id()");
    }

    @Override
    public String name() {
      throw new AssertionError("reporting must not call name()");
    }

    @Override
    public String description() {
      throw new AssertionError("reporting must not call description()");
    }
  }
}
