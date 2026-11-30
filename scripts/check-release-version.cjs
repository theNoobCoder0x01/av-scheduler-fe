const { version } = require("../package.json");
const { checkReleaseVersion } = require("./release-config.cjs");
try {
  checkReleaseVersion(version, process.env.GITHUB_REF_TYPE, process.env.GITHUB_REF_NAME);
  console.log(`Building BAPS AV Scheduler ${version}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
