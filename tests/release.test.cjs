const { test } = require("node:test");
const assert = require("node:assert/strict");
const { packagingOptions, checkReleaseVersion } = require("../scripts/release-config.cjs");

test("internal builds cannot silently use developer signing credentials", () => {
  const credentials = {
    PATH: "/example", CSC_LINK: "secret", CSC_KEY_PASSWORD: "secret",
    WIN_CSC_LINK: "secret", APPLE_ID: "secret", AZURE_CLIENT_SECRET: "secret",
  };
  const { args, env } = packagingOptions("mac", "arm64", false, credentials);
  assert.equal(env.PATH, credentials.PATH);
  assert.equal(env.CSC_LINK, undefined);
  assert.equal(env.WIN_CSC_LINK, undefined);
  assert.equal(env.APPLE_ID, undefined);
  assert.equal(env.AZURE_CLIENT_SECRET, undefined);
  assert.equal(env.CSC_IDENTITY_AUTO_DISCOVERY, "false");
  assert(args.includes("--config.mac.identity=-"));
  assert(args.includes("--config.mac.sign=./scripts/sign-mac-adhoc.cjs"));
  assert(args.includes("--config.forceCodeSigning=true"));
  assert(args.includes("--config.mac.notarize=false"));
  assert.equal(credentials.CSC_LINK, "secret", "do not mutate the caller's environment");
});

test("internal Mac signer bypasses certificate lookup, preserves entitlements, and propagates failures", async () => {
  const fs = require("node:fs");
  const vm = require("node:vm");
  let captured;
  let failure;
  const builderRequire = name => {
    assert.equal(name, "@electron/osx-sign");
    return { signAsync: async options => { captured = options; if (failure) throw failure; } };
  };
  builderRequire.resolve = name => name;
  const sandbox = {
    module: { exports: {} },
    require: Object.assign(name => {
      assert.equal(name, "node:module");
      return { createRequire: () => builderRequire };
    }, { resolve: name => name }),
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../scripts/sign-mac-adhoc.cjs"), "utf8"), sandbox);
  const sign = sandbox.module.exports;
  const options = { app: "/tmp/App With Spaces.app", strictVerify: false, optionsForFile: () => ({ entitlements: "internal.plist", hardenedRuntime: true }) };
  await sign(options);
  assert.equal(captured.app, options.app);
  assert.equal(captured.identity, "-");
  assert.equal(captured.identityValidation, false);
  assert.equal(captured.preAutoEntitlements, false);
  assert.equal(captured.strictVerify, undefined, "use the pinned signer's strict default; true emits invalid --strict=true");
  const perFile = captured.optionsForFile(options.app);
  assert.equal(perFile.entitlements, "internal.plist");
  assert.equal(perFile.hardenedRuntime, true);
  assert.equal(perFile.timestamp, "none");
  failure = new Error("codesign failed");
  await assert.rejects(() => sign(options), /codesign failed/);
});

test("signed builds fail early without credentials and never publish during packaging", () => {
  assert.throws(() => packagingOptions("mac", "arm64", true, {}), /missing: CSC_LINK/);
  assert.throws(() => packagingOptions("win", "x64", true, {}), /WIN_CSC_LINK/);
  const { args } = packagingOptions("win", "x64", true, { WIN_CSC_LINK: "certificate", WIN_CSC_KEY_PASSWORD: "password" });
  assert(args.includes("--config.forceCodeSigning=true"));
  assert.equal(args[args.indexOf("--publish") + 1], "never");
  assert.throws(() => packagingOptions("win", "universal", false), /architecture/);
});

test("release tags must match the packaged version; branch builds need no tag", () => {
  assert.doesNotThrow(() => checkReleaseVersion("0.2.0", "branch", "main"));
  assert.doesNotThrow(() => checkReleaseVersion("0.2.0", "tag", "v0.2.0"));
  assert.throws(() => checkReleaseVersion("0.2.0", "tag", "v0.3.0"), /does not match/);
});
