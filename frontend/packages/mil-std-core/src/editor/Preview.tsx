// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { chakra, Flex } from "@chakra-ui/react";
import { FavoriteToggle, FormDialog, OcTooltip } from "@opencop/ui";
import { useDeferredValue, useState, type ReactElement } from "react";
import { useMilStdEditor } from "./MilStdEditorContext.tsx";
import { useSidc } from "./SidcContext.tsx";
import { SIDCImage } from "./SIDCImage.tsx";
import { SIDCInput } from "./SIDCInput.tsx";

const LIGHT = "#8a8a8a";
const DARK = "#6e6e6e";

/** A checkerboard behind a symbol, so its transparent parts read as transparent. */
function checkerboard(tile: number) {
    const half = tile / 2;
    return {
        backgroundImage: `
            linear-gradient(45deg, ${LIGHT} 25%, transparent 25%),
            linear-gradient(-45deg, ${LIGHT} 25%, transparent 25%),
            linear-gradient(45deg, transparent 75%, ${LIGHT} 75%),
            linear-gradient(-45deg, transparent 75%, ${LIGHT} 75%)
        `,
        backgroundColor: DARK,
        backgroundSize: `${tile}px ${tile}px`,
        backgroundPosition: `0 0, 0 ${half}px, ${half}px -${half}px, -${half}px 0`,
    } as const;
}

/**
 * The editor's footer: the code's image on a checkerboard, the code field and the favorite star.
 * Clicking the image opens it larger in a dialog.
 */
export function Preview(): ReactElement {
    const { history, labels } = useMilStdEditor();
    const { sidc, modifiers } = useSidc();
    const code = sidc.toString();
    const deferredCode = useDeferredValue(code);
    const favorite = history.favorites.find((f) => f.sidc === code);
    const recent = history.recents.find((r) => r.sidc === code);
    const [enlarged, setEnlarged] = useState(false);

    return (
        <Flex bg="bg.elevated" w="full" borderTopWidth="1px" px="2" py="1.5" gap="2" align="end">
            <OcTooltip content={labels.preview.enlarge} uppercase={false}>
                <chakra.button
                    type="button"
                    aria-label={labels.preview.enlarge}
                    flexShrink={0}
                    cursor="zoom-in"
                    borderRadius="sm"
                    _focusVisible={{ outline: "2px solid", outlineColor: "brand.focusRing" }}
                    onClick={() => setEnlarged(true)}
                >
                    <SIDCImage boxSize="10" sidc={deferredCode} {...checkerboard(10)} />
                </chakra.button>
            </OcTooltip>
            <SIDCInput />
            <FavoriteToggle
                favorited={!!favorite}
                initialLabel={favorite?.label || recent?.label || ""}
                onAdd={(label) => {
                    history.addFavorite({ sidc: code, modifiers: { ...modifiers }, label });
                    if (label) history.updateRecentLabel(code, label);
                }}
                onRemove={() => history.removeFavoriteByKey(code)}
                labels={labels.favorite}
            />
            <FormDialog
                open={enlarged}
                onClose={() => setEnlarged(false)}
                title={labels.preview.title}
                secondaryText={code}
                size="sm"
                primaryClose
            >
                <Flex justify="center">
                    <SIDCImage boxSize="64" sidc={deferredCode} alt={code} {...checkerboard(24)} />
                </Flex>
            </FormDialog>
        </Flex>
    );
}
