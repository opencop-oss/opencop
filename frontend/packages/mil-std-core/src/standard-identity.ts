// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/** A frame shape name, not markup — the core stays React-free, so the UI draws the frame. */
export type StandardIdentityFrame =
    | "circle"
    | "circle-dashed"
    | "rect"
    | "rect-dashed"
    | "square"
    | "diamond"
    | "diamond-dashed";

/** The locale-key stem of each 2525D standard identity; each plugin maps it to its own label key. */
export type StandardIdentityKey =
    | "pending"
    | "unknown"
    | "assumedFriend"
    | "friend"
    | "neutral"
    | "suspect"
    | "hostile";

/** A 2525D standard identity: its digit (SIDC position 4), name, affiliation colour and frame. */
export interface StandardIdentity {
    /** The D-family identity digit. */
    readonly code: string;
    readonly label: string;
    readonly localeKey: StandardIdentityKey;
    /** Affiliation colour. Dashed frames, not colour, separate Pending from Unknown, Assumed Friend from Friend and Suspect from Hostile. */
    readonly color: string;
    readonly frame: StandardIdentityFrame;
}

const UNKNOWN = "#ffff00ff";
const FRIEND = "#00b8fbff";
const NEUTRAL = "#00ff04ff";
const HOSTILE = "#ff3d3dff";

/**
 * The seven 2525D standard identities, in code order (identity digits 0-6, the same in 2525E),
 * with their colours and frames. A plugin narrows the list to what its tool offers.
 */
export const STANDARD_IDENTITIES: readonly StandardIdentity[] = [
    { code: "0", label: "Pending", localeKey: "pending", color: UNKNOWN, frame: "circle-dashed" },
    { code: "1", label: "Unknown", localeKey: "unknown", color: UNKNOWN, frame: "circle" },
    {
        code: "2",
        label: "Assumed Friend",
        localeKey: "assumedFriend",
        color: FRIEND,
        frame: "rect-dashed",
    },
    { code: "3", label: "Friend", localeKey: "friend", color: FRIEND, frame: "rect" },
    { code: "4", label: "Neutral", localeKey: "neutral", color: NEUTRAL, frame: "square" },
    {
        code: "5",
        label: "Suspect/Joker",
        localeKey: "suspect",
        color: HOSTILE,
        frame: "diamond-dashed",
    },
    { code: "6", label: "Hostile/Faker", localeKey: "hostile", color: HOSTILE, frame: "diamond" },
];
