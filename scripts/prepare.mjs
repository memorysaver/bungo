#!/usr/bin/env node
// Build dist/cli.mjs for git installs (`npm i github:memorysaver/bungo#...`).
// npm's git-prepare hook can run this in the clone under a global/--prefix
// install, with npm_config_* inherited and no node_modules in the clone.
// A nested `npm install` must not inherit those flags, or it will install
// this package into a prefix instead of installing this package's dependencies.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vp = path.join(root, "node_modules", "vite-plus", "bin", "vp");

function cleanEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (/^npm_/i.test(key)) continue;
    env[key] = value;
  }
  env.npm_config_global = "false";
  return env;
}

function run(command, args, env) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", env });
  if (result.status) process.exit(result.status ?? 1);
}

if (!existsSync(vp)) {
  run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], cleanEnv());
}

if (!existsSync(vp)) {
  console.error("prepare: vite-plus is not installed; cannot build dist/cli.mjs");
  process.exit(1);
}

run("node", [vp, "pack"], cleanEnv());
