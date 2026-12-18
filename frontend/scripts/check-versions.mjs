#!/usr/bin/env node
// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Checks the product version the source tree carries.
// Usage: node scripts/check-versions.mjs [--branch <name>]
//
// 1. Lockstep: the root package.json and every workspace carry one version.
// 2. That version fits the branch:
//    - on a release branch (`release/X.Y.Z` or `release/X.Y.Z-YYYY-MM-DD`), it is exactly X.Y.Z;
//    - on `main`, and on any branch that merges into it, its major.minor is greater than the
//      newest release tag's (`vX.Y.Z`), so `main` carries the next release's version;
//    - any other `release/*` branch (a rehearsal, say) is not checked against its name.
// The branch is, in order: --branch, the merge request's target branch, the pipeline's branch,
// then the checked-out branch.
import { execFileSync } from "node:child_process";
import { globSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { VERSION } from "./app-version.mjs";

/** A release branch, as the release pipeline names it; the capture is its version. */
export const RELEASE_BRANCH = /^release\/v?(\d+\.\d+\.\d+)(?:-\d{4}-\d{2}-\d{2})?$/;
/** A release tag. Older tags carried the date. */
export const RELEASE_TAG = /^v(\d+)\.(\d+)\.(\d+)(?:-\d{4}-\d{2}-\d{2})?$/;

/**
 * Problems with the lockstep version under `root`: an invalid root version, a workspace off it,
 * or a `package-lock.json` record of the root or a workspace folder off it. The lockfile keeps
 * its own copy of each version, which `npm version` updates and a hand edit does not.
 */
export function lockstepProblems(root) {
    const readJson = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
    const { version, workspaces = [] } = readJson("package.json");
    const problems = [];
    if (!VERSION.test(version ?? ""))
        problems.push(`package.json version "${version}" is not X.Y.Z or X.Y.Z-<prerelease>`);
    for (const manifest of globSync(
        workspaces.map((folder) => `${folder}/package.json`),
        { cwd: root },
    ).sort()) {
        const workspace = readJson(manifest);
        if (workspace.version !== version)
            problems.push(
                `${manifest} (${workspace.name}) is at ${workspace.version}, not the root's ${version}`,
            );
    }
    const { packages = {} } = readJson("package-lock.json");
    for (const [path, entry] of Object.entries(packages)) {
        if (path.split("/").includes("node_modules") || entry.version === version) continue;
        problems.push(
            `package-lock.json records ${path || "the root"} at ${entry.version}, not ${version}: run npm install`,
        );
    }
    return problems;
}

/** The newest release tag among `tags`, as `{ tag, major, minor, patch }`, or `null`. */
export function newestReleaseTag(tags) {
    return tags
        .map((tag) => tag.match(RELEASE_TAG))
        .filter(Boolean)
        .map(([tag, major, minor, patch]) => ({
            tag,
            major: Number(major),
            minor: Number(minor),
            patch: Number(patch),
        }))
        .reduce(
            (newest, candidate) =>
                !newest ||
                candidate.major > newest.major ||
                (candidate.major === newest.major && candidate.minor > newest.minor) ||
                (candidate.major === newest.major &&
                    candidate.minor === newest.minor &&
                    candidate.patch > newest.patch)
                    ? candidate
                    : newest,
            null,
        );
}

/**
 * Problems with `version` on `branch`. `readTags` is called only for the `main` rule, and
 * returns the repository's tag names.
 */
export function branchProblems(version, branch, readTags) {
    const release = branch.match(RELEASE_BRANCH);
    if (release)
        return version === release[1]
            ? []
            : [
                  `${branch} must carry its release version ${release[1]} in package.json, not ${version}. ` +
                      `Run: npm version ${release[1]} --workspaces --include-workspace-root --no-git-tag-version`,
              ];
    if (branch.startsWith("release/")) return [];

    const newest = newestReleaseTag(readTags());
    if (!newest)
        return [
            "no release tag (vX.Y.Z) found, so the version on main cannot be checked; fetch the tags (git fetch --tags)",
        ];
    const [, major, minor] = version.match(VERSION).map(Number);
    const ahead = major > newest.major || (major === newest.major && minor > newest.minor);
    return ahead
        ? []
        : [
              `main must carry the next release's version: ${version} is not ahead of ${newest.tag} on major.minor. ` +
                  `Run: npm version ${newest.major}.${newest.minor + 1}.0-dev --workspaces --include-workspace-root --no-git-tag-version`,
          ];
}

/**
 * Tag names from the local repository and from `origin` together, so neither a CI clone that
 * fetched no old tags nor a local clone that lacks the newest tag hides a release. When `origin`
 * cannot be read (offline, or no such remote), the clone's tags alone. `onSource` receives where
 * the tags came from: `"the clone and origin (git ls-remote --tags origin)"` or
 * `"the clone (origin unreachable)"`.
 */
export function gitTags(root, onSource = () => {}) {
    const git = (...args) =>
        execFileSync("git", ["-C", root, ...args], {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
        });
    const local = git("tag", "--list", "v*").split("\n").filter(Boolean);
    let remote;
    try {
        remote = git("ls-remote", "--tags", "--refs", "origin", "v*")
            .split("\n")
            .map((line) => line.split("refs/tags/")[1])
            .filter(Boolean);
    } catch {
        onSource("the clone (origin unreachable)");
        return local;
    }
    onSource("the clone and origin (git ls-remote --tags origin)");
    return [...new Set([...local, ...remote])].sort();
}

function currentBranch(args, root) {
    const flag = args.indexOf("--branch");
    if (flag !== -1) {
        if (!args[flag + 1]) throw new Error("--branch needs a name");
        return args[flag + 1];
    }
    const fromCi = process.env.CI_MERGE_REQUEST_TARGET_BRANCH_NAME || process.env.CI_COMMIT_BRANCH;
    if (fromCi) return fromCi;
    return execFileSync("git", ["-C", root, "rev-parse", "--abbrev-ref", "HEAD"], {
        encoding: "utf8",
    }).trim();
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2);
    const root = resolve(fileURLToPath(import.meta.url), "../..");
    const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    const problems = lockstepProblems(root);
    let branch = "";
    if (problems.length === 0) {
        branch = currentBranch(args, root);
        problems.push(
            ...branchProblems(version, branch, () =>
                gitTags(root, (source) => console.log(`Release tags read from ${source}.`)),
            ),
        );
    }
    if (problems.length > 0) {
        console.error("Version check failed:");
        for (const problem of problems) console.error(`  - ${problem}`);
        process.exit(1);
    }
    console.log(`Version check passed: every package carries ${version} (branch ${branch}).`);
}
