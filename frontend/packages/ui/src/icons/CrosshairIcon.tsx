// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/** The crosshair's four arms, each stopping short of the centre. */
const ARMS = [
    { id: "left", x1: 0, y1: 12, x2: 9, y2: 12 },
    { id: "right", x1: 15, y1: 12, x2: 24, y2: 12 },
    { id: "top", x1: 12, y1: 0, x2: 12, y2: 9 },
    { id: "bottom", x1: 12, y1: 15, x2: 12, y2: 24 },
] as const;

export interface CrosshairIconProps {
    /** Rendered width and height in pixels. */
    size?: number;
    /** Arm thickness in the 24-unit drawing; thicker reads better at icon sizes. */
    strokeWidth?: number;
    /** Adds a dark outline under the arms, for contrast over map imagery. */
    outlined?: boolean;
}

/**
 * The map's centre crosshair: four arms around a centre dot, drawn in the current text colour.
 * The same mark marks "go to this place on the map" in buttons.
 */
export function CrosshairIcon({
    size = 16,
    strokeWidth = 2,
    outlined = false,
}: CrosshairIconProps) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
            {outlined &&
                ARMS.map(({ id, ...arm }) => (
                    <line
                        key={`shadow-${id}`}
                        {...arm}
                        stroke="black"
                        strokeWidth={strokeWidth + 1.5}
                        strokeOpacity="0.3"
                    />
                ))}
            {ARMS.map(({ id, ...arm }) => (
                <line key={id} {...arm} stroke="currentColor" strokeWidth={strokeWidth} />
            ))}
            <circle cx="12" cy="12" r={strokeWidth} fill="currentColor" />
        </svg>
    );
}
