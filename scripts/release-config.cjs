const platforms = new Set(["mac", "win", "linux"]);
const architectures = new Set(["x64", "arm64"]);

function packagingOptions(platform, architecture, signed, environment = process.env) {
  if (!platforms.has(platform) || !architectures.has(architecture)) {
    throw new Error("Use platform mac, win or linux, and architecture x64 or arm64");
  }
  const env = { ...environment };
  const args = [`--${platform}`, `--${architecture}`, "--publish", "never"];
  if (!signed) {
    for (const key of Object.keys(env)) {
      if (/^(CSC_|WIN_CSC_|APPLE_|AZURE_)/.test(key)) delete env[key];
    }
    env.CSC_IDENTITY_AUTO_DISCOVERY = "false";
    if (platform === "mac") {
      // Builder 26.0.12 looks up "-" as a keychain identity. Use a custom
      // signer so internal builds receive a real ad-hoc bundle signature.
      args.push("--config.mac.identity=-", "--config.mac.notarize=false",
        "--config.mac.sign=./scripts/sign-mac-adhoc.cjs",
        "--config.forceCodeSigning=true",
        "--config.mac.entitlements=resources/entitlements.mac.adhoc.plist",
        "--config.mac.entitlementsInherit=resources/entitlements.mac.adhoc.plist");
    }
  } else {
    const required = platform === "mac"
      ? ["CSC_LINK", "CSC_KEY_PASSWORD", "APPLE_ID", "APPLE_APP_SPECIFIC_PASSWORD", "APPLE_TEAM_ID"]
      : platform === "win" ? ["WIN_CSC_LINK", "WIN_CSC_KEY_PASSWORD"] : [];
    const missing = required.filter(key => !env[key]);
    if (missing.length) throw new Error(`Signed ${platform} build is missing: ${missing.join(", ")}`);
    args.push("--config.forceCodeSigning=true");
    if (platform === "mac") args.push("--config.mac.notarize=true");
  }
  return { args, env };
}

function checkReleaseVersion(version, refType, refName) {
  if (refType === "tag" && refName !== `v${version}`) {
    throw new Error(`Tag ${refName} does not match package.json version ${version}. Expected v${version}.`);
  }
}

module.exports = { packagingOptions, checkReleaseVersion };
