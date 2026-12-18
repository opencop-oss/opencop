// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Focused trigger interfaces for connection behavior contributions.
 *
 * <p>On-connect messages are ordered and sequential, and so are on-connect actions, apart from the
 * socket; recurring messages are independently fixed-delay; receive-idle message and reconnect
 * behaviors are singular per connection schema version. Implementations may combine trigger
 * interfaces only when they represent one cohesive behavior intent.
 */
package com.opencop.core.sdk.ports.integration.connection.behavior.capability;
