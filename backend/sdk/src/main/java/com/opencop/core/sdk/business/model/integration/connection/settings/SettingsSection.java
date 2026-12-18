// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection.settings;

import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/** A named group of settings fields owned by one concern of an integration. */
public record SettingsSection(String name, String label, List<SettingsField> fields) {

  public SettingsSection {
    if (name == null || name.isBlank()) {
      throw new IllegalArgumentException("Settings section name must not be blank");
    }
    if (label == null || label.isBlank()) {
      throw new IllegalArgumentException("Settings section label must not be blank: " + name);
    }
    fields = List.copyOf(Objects.requireNonNull(fields, "fields"));
    var names = new HashSet<String>();
    for (var field : fields) {
      if (!names.add(field.name())) {
        throw new IllegalArgumentException("Duplicate settings field " + name + "." + field.name());
      }
    }
    requireValidControls(name, fields);
  }

  /**
   * Each switch may control only declared, non-BOOLEAN fields of this section, and each field
   * answers to at most one switch, so a client always knows which switch disables it.
   */
  private static void requireValidControls(String section, List<SettingsField> fields) {
    var controlled = new HashSet<String>();
    for (var field : fields) {
      if (!(field instanceof SettingsField.BooleanField toggle)) {
        continue;
      }
      for (var target : toggle.controls()) {
        var declared =
            fields.stream().filter(candidate -> candidate.name().equals(target)).findFirst();
        if (declared.isEmpty() || declared.get() instanceof SettingsField.BooleanField) {
          throw new IllegalArgumentException(
              "Switch "
                  + SettingsField.path(section, toggle.name())
                  + " must control a declared non-BOOLEAN field of its section: "
                  + target);
        }
        if (!controlled.add(target)) {
          throw new IllegalArgumentException(
              "Settings field "
                  + SettingsField.path(section, target)
                  + " is controlled by more than one switch");
        }
      }
    }
  }

  public Optional<SettingsField> field(String fieldName) {
    return fields.stream().filter(field -> field.name().equals(fieldName)).findFirst();
  }
}
