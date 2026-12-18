// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.endpoint.appmetadata;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.annotation.Nullable;
import java.time.Instant;

@Schema(
    description =
        "System license status. UNRESTRICTED identifies a build with licensing disabled. "
            + "VALID identifies a verified grant whose term is active. RESTRICTED identifies a license issue. "
            + "Backend services continue to run when metadata reports RESTRICTED. "
            + "Only global administrators see the trusted restricted build ID.",
    examples = {
      "{\"state\":\"UNRESTRICTED\"}",
      "{\"state\":\"VALID\",\"expiresAt\":\"2032-05-01T00:00:00Z\"}",
      "{\"state\":\"RESTRICTED\",\"reason\":\"EXPIRED\",\"expiresAt\":\"2032-05-01T00:00:00Z\",\"licenseId\":\"example-site\"}",
      "{\"state\":\"RESTRICTED\",\"reason\":\"BUILD_CONFIGURATION\"}"
    })
@JsonInclude(JsonInclude.Include.NON_NULL)
public record SystemLicenseResponse(
    @Schema(requiredMode = Schema.RequiredMode.REQUIRED) State state,
    @Schema(
            description =
                "Present for RESTRICTED. EXPIRED means the verified term ended. "
                    + "MISSING means no grant was stored. INVALID means the stored grant failed validation. "
                    + "BUILD_CONFIGURATION means the build's licensing configuration is invalid or unreadable.")
        @Nullable
        Reason reason,
    @Schema(
            type = "string",
            format = "date-time",
            description =
                "Signed UTC expiry from a verified grant. Present for VALID and for RESTRICTED with reason EXPIRED.")
        @JsonFormat(shape = JsonFormat.Shape.STRING)
        @Nullable
        Instant expiresAt,
    @Schema(description = "Global-admin diagnostic ID from the validated restricted build.")
        @Nullable
        String licenseId) {

  /** Wire values for the license decision in app metadata. */
  public enum State {
    /** The build has licensing disabled. */
    UNRESTRICTED,
    /** A verified grant is active. */
    VALID,
    /** A license issue exists. See the reason for diagnosis. */
    RESTRICTED
  }

  /** Wire values explaining a restricted decision. */
  public enum Reason {
    /** The verified grant reached its signed expiry. */
    EXPIRED,
    /** The grant store confirmed no grant was present. */
    MISSING,
    /** The stored grant failed verification. */
    INVALID,
    /** The build's licensing configuration is invalid or unreadable. */
    BUILD_CONFIGURATION
  }
}
