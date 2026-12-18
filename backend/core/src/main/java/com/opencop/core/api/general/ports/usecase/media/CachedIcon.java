// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.usecase.media;

/**
 * An icon's image, as Core serves it.
 *
 * @param filename the name it was imported under, offered when it downloads; null when it has none
 */
public record CachedIcon(byte[] bytes, String mimeType, String filename) {}
