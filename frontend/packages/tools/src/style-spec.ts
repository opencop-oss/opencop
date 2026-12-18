// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ComponentType } from "react";
import type { Element } from "@opencop/elements";

/*
 * The formatting bar's inputs. An element type declares them (`registerElementType`'s
 * `style`), and the host shows them while any session draws or edits an element of that type.
 */

export interface InputSpec<T> {
    defaultValue: T;
    onChange: (element: Element, v: T) => void;
}

export interface SliderSpec extends InputSpec<number> {
    type: "slider";
    min: number;
    max: number;
    step: number;
}

export interface SwatchSpec extends InputSpec<string> {
    type: "swatch";
}

export interface NumberSpec extends InputSpec<number> {
    type: "number";
    min?: number;
    max?: number;
    step?: number;
    suffix?: string;
}

export interface SelectSpec extends InputSpec<string> {
    type: "select";
    items: readonly string[];
}

export interface WeightSpec extends InputSpec<number> {
    type: "weight";
    min: number;
    max: number;
    step: number;
}

export interface PatternSpec extends InputSpec<string> {
    type: "pattern";
    items: readonly string[];
}

/** One formatting-bar item, shown while a session draws or edits an element of the type that declares it. */
export interface StyleSpec {
    label: string;
    /** i18n key used for display. Falls back to `label` if not set. */
    labelKey?: string;
    input: SliderSpec | NumberSpec | SwatchSpec | SelectSpec | WeightSpec | PatternSpec;
    icon?: ComponentType;
}
