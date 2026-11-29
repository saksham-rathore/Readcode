const { mkdirSync, writeFileSync } = require("node:fs");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const { appOrigin } = require("./placement.cjs");

process.chdir(__dirname);
const release = process.argv[2] === "package";
if (!["win32", "darwin"].includes(process.platform)) throw new Error("Build Readcode on Windows or macOS.");
const configured = process.env.READCODE_DESKTOP_ORIGIN;
const origin = appOrigin(configured || (release ? "" : "http://localhost:3000"), !release);
mkdirSync("generated", { recursive: true });
if (process.platform === "darwin") {
  const architectures = release ? ["arm64", "x86_64"] : [process.arch === "arm64" ? "arm64" : "x86_64"];
  for (const architecture of architectures) {
    run("xcrun", ["swiftc", "-O", "-target", `${architecture}-apple-macos12.0`,
      "-o", `generated/notch-geometry-${architecture}`, "mac/NotchGeometry.swift"]);
  }
  run("xcrun", ["lipo", "-create", ...architectures.map(architecture => `generated/notch-geometry-${architecture}`),
    "-output", "generated/notch-geometry"]);
}
if (release) {
  writeFileSync("generated/release.json", JSON.stringify({ origin }));
  const builder = require.resolve("electron-builder/out/cli/cli.js");
  run(process.execPath, [builder, "--publish", "never", ...process.argv.slice(3)]);
} else {
  const env = { ...process.env, READCODE_DESKTOP_ORIGIN: origin };
  delete env.ELECTRON_RUN_AS_NODE;
  run(require("electron"), [path.resolve(".")], env);
}

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
