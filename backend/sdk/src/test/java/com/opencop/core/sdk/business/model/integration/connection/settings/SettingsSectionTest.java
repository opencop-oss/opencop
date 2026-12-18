// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection.settings;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import com.opencop.core.sdk.business.model.integration.connection.settings.SettingsField.BooleanField;
import com.opencop.core.sdk.business.model.integration.connection.settings.SettingsField.DurationField;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;

class SettingsSectionTest {

  private static final DurationField INTERVAL =
      new DurationField(
          "interval",
          "Interval",
          Duration.ofSeconds(1),
          Duration.ofMinutes(1),
          Duration.ofSeconds(5));
  private static final DurationField TIMEOUT =
      new DurationField(
          "timeout",
          "Timeout",
          Duration.ofSeconds(1),
          Duration.ofMinutes(1),
          Duration.ofSeconds(9));

  @Test
  void acceptsASwitchControllingDeclaredFieldsOfItsSection() {
    var toggle = new BooleanField("enabled", "Enabled", true, List.of("interval", "timeout"));

    var section = new SettingsSection("feed", "Feed", List.of(toggle, INTERVAL, TIMEOUT));

    assertThat(((BooleanField) section.field("enabled").orElseThrow()).controls())
        .containsExactly("interval", "timeout");
  }

  @Test
  void aSwitchWithoutControlsControlsNothing() {
    assertThat(new BooleanField("enabled", "Enabled", true).controls()).isEmpty();
  }

  @Test
  void rejectsASwitchControllingAnUndeclaredField() {
    var toggle = new BooleanField("enabled", "Enabled", true, List.of("missing"));

    assertThatIllegalArgumentException()
        .isThrownBy(() -> new SettingsSection("feed", "Feed", List.of(toggle, INTERVAL)))
        .withMessageContaining("feed.enabled")
        .withMessageContaining("missing");
  }

  @Test
  void rejectsASwitchControllingAnotherSwitch() {
    var other = new BooleanField("other", "Other", true);
    var toggle = new BooleanField("enabled", "Enabled", true, List.of("other"));

    assertThatIllegalArgumentException()
        .isThrownBy(() -> new SettingsSection("feed", "Feed", List.of(toggle, other)))
        .withMessageContaining("non-BOOLEAN");
  }

  @Test
  void rejectsAFieldControlledByTwoSwitches() {
    var first = new BooleanField("first", "First", true, List.of("interval"));
    var second = new BooleanField("second", "Second", true, List.of("interval"));

    assertThatIllegalArgumentException()
        .isThrownBy(() -> new SettingsSection("feed", "Feed", List.of(first, second, INTERVAL)))
        .withMessageContaining("feed.interval is controlled by more than one switch");
  }

  @Test
  void rejectsASwitchListingAFieldTwice() {
    assertThatIllegalArgumentException()
        .isThrownBy(
            () -> new BooleanField("enabled", "Enabled", true, List.of("interval", "interval")));
  }
}
