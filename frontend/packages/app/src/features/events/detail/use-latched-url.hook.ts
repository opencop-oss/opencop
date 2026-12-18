// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";

/**
 * Keeps the first URL a media element was given, ignoring later ones.
 *
 * Attachment URLs are time-limited signed links that the server re-signs periodically, and the
 * attachment list polls. Feeding each fresh link into `src` would reload a playing video, an open
 * PDF or a shown image even though the file hasn't changed. The latched URL is still valid for a
 * long while when handed out; call `refresh` when it fails (e.g. its signature expired mid-playback)
 * to switch to the latest one, optionally resuming media at `resumeAtSeconds`. `refresh` returns
 * false when there is no newer link, i.e. the failure is terminal until the element remounts.
 */
export function useLatchedUrl(url: string) {
    const [latched, setLatched] = useState({ base: url, src: url });

    const refresh = (resumeAtSeconds?: number): boolean => {
        // Only switch when there is a newer link; retrying the one that just failed would loop.
        if (latched.base === url) return false;
        const src = resumeAtSeconds && resumeAtSeconds > 0 ? `${url}#t=${resumeAtSeconds}` : url;
        setLatched({ base: url, src });
        return true;
    };

    return [latched.src, refresh] as const;
}
