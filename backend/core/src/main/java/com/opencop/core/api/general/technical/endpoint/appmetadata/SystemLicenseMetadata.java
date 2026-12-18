// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.endpoint.appmetadata;

/** Supplies the caller-visible field when this Core build includes system licensing. */
@FunctionalInterface
public interface SystemLicenseMetadata {
  SystemLicenseResponse forCaller(boolean globalAdmin);
}
