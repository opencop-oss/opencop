// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Flex, Box, IconButton, Input, mergeRefs } from "@chakra-ui/react";
import { useRef, type Ref } from "react";
import { FaMagnifyingGlass, FaXmark } from "react-icons/fa6";
import { useTranslation } from "react-i18next";

interface SearchInputProps {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    /** The field's accessible name, where it should differ from the placeholder. */
    label?: string;
    size?: "xs" | "sm" | "md";
    /** Fill the parent's width instead of a fixed size; bound it with a wrapping `Box` if needed. */
    fill?: boolean;
    /**
     * Hard cap on typed/pasted length so absurd input never reaches consumers. Defaults to 100,
     * mirroring `MAX_SEARCH_LENGTH` in `@opencop/api` (the server's search cap) — kept in sync by
     * hand since `@opencop/ui` is a leaf package and can't import the data plane.
     */
    maxLength?: number;
    /** The text input, for a caller that needs to focus it. */
    inputRef?: Ref<HTMLInputElement>;
}

export function SearchInput({
    value,
    onChange,
    placeholder,
    label,
    size = "md",
    fill = false,
    maxLength = 100,
    inputRef,
}: SearchInputProps) {
    const { t } = useTranslation();
    const isXs = size === "xs";
    const compact = size === "sm" || isXs;
    const normalWidth = isXs ? "180px" : compact ? "240px" : "280px";
    const ownRef = useRef<HTMLInputElement>(null);
    const name = label ?? placeholder ?? t("common:search");

    const clear = () => {
        onChange("");
        // The button takes focus on click; hand it back so typing can continue.
        ownRef.current?.focus();
    };

    return (
        <Flex
            role="search"
            aria-label={name}
            width={fill ? "100%" : normalWidth}
            height={isXs ? "control.panel" : compact ? "32px" : "40px"}
            position="relative"
            alignItems="center"
            borderWidth={!compact ? "1px" : undefined}
            borderColor={!compact ? "border.muted" : undefined}
            bg={!compact ? "bg.glass" : undefined}
            _focusWithin={
                !compact
                    ? {
                          borderColor: "active",
                          boxShadow: "0 0 0 1px var(--chakra-colors-active)",
                          "& [data-search-icon]": {
                              filter: "drop-shadow(0 0 6px var(--chakra-colors-active))",
                              color: "active",
                          },
                      }
                    : undefined
            }
            transition={!compact ? "border-color 0.2s, box-shadow 0.2s" : undefined}
        >
            <Box
                position="absolute"
                left={isXs ? 2 : 3}
                display="flex"
                alignItems="center"
                pointerEvents="none"
                color="fg.muted"
                zIndex={1}
                transition={!compact ? "filter 0.2s, color 0.2s" : undefined}
                data-search-icon=""
            >
                <FaMagnifyingGlass
                    size={isXs ? 10 : compact ? 12 : 14}
                    style={{ color: "currentColor" }}
                />
            </Box>
            <Input
                ref={mergeRefs(ownRef, inputRef)}
                type="search"
                flex={1}
                height="100%"
                pl={isXs ? "22px" : "32px"}
                pr={value ? (isXs ? 6 : 8) : isXs ? 1 : 3}
                // The browser's own clear control would double the one below.
                css={{ "&::-webkit-search-cancel-button": { display: "none" } }}
                fontSize={isXs ? "xs" : compact ? "xs" : "sm"}
                bg={compact ? "bg.glass" : "transparent"}
                border={compact ? undefined : "none"}
                _focus={compact ? undefined : { outline: "none" }}
                placeholder={placeholder ?? t("common:search")}
                aria-label={name}
                value={value}
                maxLength={maxLength}
                onChange={(e) => onChange(e.target.value)}
            />
            {value && (
                <IconButton
                    type="button"
                    position="absolute"
                    right={isXs ? "0.5" : "1"}
                    size="2xs"
                    variant="ghost"
                    color="fg.muted"
                    aria-label={t("ui:clearSearch")}
                    onClick={clear}
                >
                    <FaXmark size={isXs ? 10 : 12} />
                </IconButton>
            )}
        </Flex>
    );
}
