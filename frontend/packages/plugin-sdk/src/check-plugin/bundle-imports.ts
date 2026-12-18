// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

const NAME = String.raw`["']([\w@$~./][\w@$~.:/+-]*)["']`;
const NOT_A_MEMBER = String.raw`(?<![\w$.])`;
const SPECIFIER = new RegExp(
    [
        String.raw`${NOT_A_MEMBER}import\s*(?:[\w$\s{},*]+?\s*from\s*)?${NAME}`,
        String.raw`${NOT_A_MEMBER}import\(\s*${NAME}\s*\)`,
        String.raw`${NOT_A_MEMBER}export\s*[\w$\s{},*]+?\s*from\s*${NAME}`,
    ].join("|"),
    "g",
);

/**
 * The module specifiers a built ES module names: static imports, re-exports and `import()` of a
 * string literal. It reads the text with no parser, because plain Node runs the check with no
 * dependencies. To keep minified code from fooling it, `import` must not follow `.` or an
 * identifier character, and a specifier must look like a module name (no whitespace, brackets or
 * commas), so a string literal that ends in "import" is not read as an import.
 */
export function bundleImports(code: string): string[] {
    return [...code.matchAll(SPECIFIER)]
        .map(([, a, b, c]) => a ?? b ?? c)
        .filter((spec) => spec !== undefined);
}
