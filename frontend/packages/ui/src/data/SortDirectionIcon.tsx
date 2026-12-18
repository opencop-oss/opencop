// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { FaSort, FaSortDown, FaSortUp } from "react-icons/fa";

/** A list's sort state: ascending, descending, or unsorted. */
export type SortDirection = "asc" | "desc" | false;

/** The sort arrows shared by table column headers and panel list sort buttons. */
export function SortDirectionIcon({
    direction,
    size = 10,
}: {
    direction: SortDirection;
    size?: number;
}) {
    if (direction === "asc") return <FaSortUp size={size} />;
    if (direction === "desc") return <FaSortDown size={size} />;
    return <FaSort size={size} />;
}
