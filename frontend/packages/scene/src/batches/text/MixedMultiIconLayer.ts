// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { DefaultProps } from "@deck.gl/core";
import { _MultiIconLayer } from "@deck.gl/layers";
import { vs } from "./mixed-multi-icon-layer.shader";

export class MixedMultiIconLayer<DataT, ExtraProps extends object = object> extends _MultiIconLayer<
    DataT,
    ExtraProps
> {
    static defaultProps: DefaultProps = {
        ...super.defaultProps,
        getFlags: { type: "accessor", value: 0 },
    };
    static layerName = "MixedMultiIconLayer";
    static componentName = "MixedMultiIconLayer";

    getShaders() {
        return { ...super.getShaders(), vs };
    }

    initializeState(): void {
        super.initializeState();
        const am = this.getAttributeManager()!;
        // One attribute for every per-instance flag: with the collision and filter
        // extensions the shader sits at WebGL2's 16-attribute floor.
        am.addInstanced({
            instanceFlags: {
                size: 1,
                type: "uint8",
                transition: false,
                defaultValue: 0,
                accessor: "getFlags",
            },
        });
    }
}
