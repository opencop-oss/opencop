// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Gathers what `npm run pack:packages` and `npm run test:consumer` packed into one folder, for a
// CI artifact and the package registry:
//
//   plugin-artifacts/<version>/packages/   the plugin-author SDK tarballs (dist/packages/tarballs)
//   plugin-artifacts/<version>/plugins/    each plugin, as `npm pack` wrote it (dist/consumer/<dir>)
//   plugin-artifacts/<version>/SHA256SUMS  one line per tarball, for `sha256sum -c`
//   plugin-artifacts/<version>/manifest.json
//
// <version> is the package registry version of the root package.json version: a release
// version exactly (0.7.2), any other with the pipeline id (0.7.0-dev.20484; .local outside CI). Fails when a plugin folder has no packed tarball, so a missing build never passes as an
// empty folder.
//
//   node scripts/package-build/collect-artifacts.ts [--out plugin-artifacts]
import { createHash } from "node:crypto";
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { pluginFolders } from "../plugin-build/plugin-folders.ts";

const root = path.resolve(import.meta.dirname, "../..");
const { values } = parseArgs({ options: { out: { type: "string", default: "plugin-artifacts" } } });

const tarballsIn = (dir: string): string[] =>
    existsSync(dir)
        ? readdirSync(dir)
              .filter((file) => file.endsWith(".tgz"))
              .map((file) => path.join(dir, file))
        : [];

const version = (
    JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version: string }
).version;
/**
 * The folder name: the package registry version (ci/release/package-version.sh), so the
 * artifact and the registry name a build the same way. A release version stays exact; any
 * other gets the pipeline id, or `.local` outside CI.
 */
const folder = /^\d+\.\d+\.\d+$/.test(version)
    ? version
    : `${version}.${process.env.CI_PIPELINE_ID ?? "local"}`;
const out = path.resolve(root, values.out, folder);

const groups: Record<"packages" | "plugins", string[]> = {
    packages: tarballsIn(path.join(root, "dist/packages/tarballs")),
    plugins: [],
};
if (groups.packages.length === 0)
    throw new Error("no SDK tarballs in dist/packages/tarballs: run npm run pack:packages");
for (const { dir } of pluginFolders()) {
    const packed = tarballsIn(path.join(root, "dist/consumer", dir));
    if (packed.length !== 1)
        throw new Error(
            `dist/consumer/${dir} holds ${packed.length} tarballs, not one: run npm run test:consumer`,
        );
    groups.plugins.push(packed[0]);
}

rmSync(out, { recursive: true, force: true });
const files: { path: string; sha256: string }[] = [];
for (const [group, tarballs] of Object.entries(groups)) {
    if (tarballs.length === 0) continue;
    mkdirSync(path.join(out, group), { recursive: true });
    for (const tarball of tarballs) {
        const relative = `${group}/${path.basename(tarball)}`;
        copyFileSync(tarball, path.join(out, relative));
        files.push({
            path: relative,
            sha256: createHash("sha256").update(readFileSync(tarball)).digest("hex"),
        });
    }
}
writeFileSync(
    path.join(out, "SHA256SUMS"),
    files.map((file) => `${file.sha256}  ${file.path}\n`).join(""),
);
writeFileSync(
    path.join(out, "manifest.json"),
    `${JSON.stringify(
        {
            version,
            registryVersion: folder,
            commit: process.env.CI_COMMIT_SHA ?? "",
            pipeline: process.env.CI_PIPELINE_ID ?? "",
            job: process.env.CI_JOB_ID ?? "",
            files,
        },
        null,
        2,
    )}\n`,
);
console.log(`collect-artifacts: ${files.length} tarballs in ${path.relative(root, out)}`);
