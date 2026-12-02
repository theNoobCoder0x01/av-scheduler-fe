const { createRequire } = require("node:module");

module.exports = async function signMacAdhoc(options) {
  // Use the builder's pinned signer to sign nested binaries from the inside
  // out before the DMG is created. No certificate or keychain is required.
  const builderRequire = createRequire(require.resolve("electron-builder/package.json"));
  const appBuilderRequire = createRequire(builderRequire.resolve("app-builder-lib/package.json"));
  const { signAsync } = appBuilderRequire("@electron/osx-sign");
  await signAsync({
    ...options,
    identity: "-",
    identityValidation: false,
    preAutoEntitlements: false,
    // osx-sign 1.3.1 emits --strict=true for boolean true, which codesign
    // rejects. Its default (undefined) enables the valid bare --strict flag.
    strictVerify: undefined,
    optionsForFile: file => ({ ...options.optionsForFile(file), timestamp: "none" }),
  });
};
