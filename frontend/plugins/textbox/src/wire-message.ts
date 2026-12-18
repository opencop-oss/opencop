// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The fields of the host's wire message for an element that this plugin's decoders read.
 * The host hands its own message type, which carries these fields; it is declared here
 * because that type is not in a package a plugin installs.
 */
export interface WireMessage {
    readonly positions: number[];
    readonly values: Readonly<
        Record<
            string,
            {
                readonly string?: string | null;
                readonly double?: number | null;
                readonly bool?: boolean | null;
            }
        >
    >;
}
