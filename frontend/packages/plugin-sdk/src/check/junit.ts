// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import _ from "lodash"; // default import: plain Node runs this file, and lodash is CommonJS
import type { OwnerCheckResult } from "./index.ts";

/**
 * `results` as a JUnit report with one test case per owner and check, so a CI test
 * summary names the bundle that broke rather than one case for every owner.
 */
export function toJUnit(results: readonly OwnerCheckResult[]): string {
    const failures = results.filter(({ problems }) => problems.length > 0).length;
    const seconds = results.reduce((total, result) => total + result.seconds, 0).toFixed(3);
    const cases = results.map(({ owner, check, problems, seconds: elapsed }) => {
        const name = _.escape(`${check}: ${owner}`);
        const time = elapsed.toFixed(3);
        if (problems.length === 0)
            return `        <testcase classname="i18n" name="${name}" time="${time}"/>`;
        const message = _.escape(`${owner} failed the ${check} check`);
        return [
            `        <testcase classname="i18n" name="${name}" time="${time}">`,
            `            <failure message="${message}">${_.escape(problems.join("\n"))}</failure>`,
            "        </testcase>",
        ].join("\n");
    });
    return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        `<testsuites name="i18n" tests="${results.length}" failures="${failures}" time="${seconds}">`,
        `    <testsuite name="i18n" tests="${results.length}" failures="${failures}" time="${seconds}">`,
        ...cases,
        "    </testsuite>",
        "</testsuites>",
        "",
    ].join("\n");
}
