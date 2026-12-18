// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Highlight } from "@chakra-ui/react";

export interface SearchHighlightProps {
    text: string;
    /** The search term; its first case-insensitive match in `text` is marked. */
    query: string;
}

/** Search-result text with the matched part tinted, like selected text. */
export function SearchHighlight({ text, query }: SearchHighlightProps) {
    const term = query.trim();
    if (!term) return text;
    return (
        <Highlight
            query={term}
            ignoreCase
            matchAll={false}
            styles={{ bg: "active/30", color: "inherit", px: "0.5" }}
        >
            {text}
        </Highlight>
    );
}
