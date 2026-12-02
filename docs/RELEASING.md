# Building and releasing BAPS AV Scheduler

You can manage Windows and macOS releases from your Mac. GitHub runs the actual builds on its Windows and macOS machines. You do not need a local Windows VM.

## What is configured

The **Build Desktop Installers** workflow creates these downloads:

| Artifact | Installer inside | Use on |
| --- | --- | --- |
| `installers-win-x64` | `BAPS-AV-Scheduler-VERSION-win-x64.exe` | Windows x64 PCs |
| `installers-mac-arm64` | `BAPS-AV-Scheduler-VERSION-mac-arm64.dmg` | Apple Silicon Macs (M series) |
| `installers-mac-x64` | `BAPS-AV-Scheduler-VERSION-mac-x64.dmg` | Intel Macs |

The two Mac installers are separate downloads. Each platform/architecture gets its own native runner and SQLite build. Windows ARM64 is not included in this initial setup.

Each job installs locked dependencies with `npm ci`, runs regression tests and a standalone TypeScript check, compiles the application, packages it, checks the packaged files, and loads the shipped SQLite addon using the shipped Electron runtime against an in-memory database. Mac builds also require a valid bundle signature with `codesign --verify --deep --strict`. The standalone check reports compiler errors together before Next.js starts its build. The root Node types match the version used by Electron. Jobs upload installers and SHA-256 checksums only after those checks pass. This check does not replace testing the installed GUI and VLC playback.

## 1. Put the workflow on GitHub

The files must first be committed and pushed to this repository's default branch (`main`). Local files do not activate GitHub Actions. Include the application changes and tests that the workflow builds, the updated `package.json`/`package-lock.json`, `.nvmrc`, `.github/workflows/build-desktop.yml`, the release scripts, and `resources/`.

Review your changes before committing; there may also be unrelated local edits or deleted playlists. Do not add private media, playlists containing sensitive paths, certificates, or passwords to the release commit. If you use a pull request, merge it into `main` before the first manual run.

Repository: <https://github.com/theNoobCoder0x01/av-scheduler-fe>

If Actions is disabled, open **Settings → Actions → General** and enable Actions for this repository. Its policy must allow `actions/checkout`, `actions/setup-node`, `actions/upload-artifact`, and `actions/download-artifact`. The workflow declares the token permissions it needs: builds have read access; the draft-release job has write access to repository contents. An organization policy can restrict these permissions.

You do **not** need to create a personal access token or signing secrets for the first build. GitHub provides the workflow token automatically. Private repositories use your account's Actions allowance and artifact storage; check the Actions billing page if a run is blocked by a spending limit.

## 2. Run your first build

1. Open <https://github.com/theNoobCoder0x01/av-scheduler-fe/actions>.
2. Select **Build Desktop Installers** in the left sidebar.
3. Click **Run workflow**, choose **main**, and leave the signing checkbox **off**.
4. Click the green **Run workflow** button.
5. Open the new run to watch the three build jobs. Expand a failed step to see its error.
6. Once a build job succeeds, click **Summary** in the run's left sidebar. Use the direct download link in that platform's job summary, or scroll to **Artifacts**.
7. Download the artifact for your computer, unzip it, and open the `.exe` or `.dmg` inside. GitHub artifact downloads require signing in with repository read access.

If **Run workflow** is absent, check that the workflow has reached the default branch and that your GitHub account has permission to run it. Manual runs produce downloadable artifacts; they do not create a GitHub Release. Artifacts are retained for 14 days, subject to repository policy.

### Why is the draft-release job skipped?

For a manual run on `main`, **Draft release (version-tag pushes only)** is intentionally skipped. The installers have already been uploaded by the three build jobs; the draft-release job only copies those downloads into a versioned GitHub draft release after a `v*` tag push. Re-running a manual build keeps the same event and ref, so it does not change this condition.

Select **Summary**, rather than the skipped job, to find the download links and **Artifacts** list. You do not need to create a release or rebuild to download a successful run's installers. To create a versioned draft release, follow section 4 below.

## 3. Test the installers

On a test computer, install the app, open it, select a playlist folder, load M3U/XSPF files, and test a scheduled action. Test built-in playback and, if used, VLC playback. VLC must be installed separately; media files are also separate from the installer. Windows installation and playback should be checked on Windows, even though you can trigger its build from your Mac.

User data stays in the existing `~/.baps-scheduler/` folder (`db.sqlite`, `settings.json`, and the default playlists folder). On Windows, `~` means your user profile folder. The workflow does not copy your computer's settings, database, or media into the installer. Back up this folder before testing upgrades with real schedules.

The first builds use no paid certificates. Windows is unsigned. macOS uses an ad-hoc signature and is **not notarized**; this is not a Developer ID signature. Security prompts or blocks are expected. Only open builds you trust through the operating system's supported approval process. Certificate signing is a separate optional setup below.

### Opening a trusted internal Mac build

An ad-hoc signature allows the bundle to pass integrity checks, but does not establish a verified developer identity or provide Apple notarization. macOS may still block a downloaded internal build. Try **System Settings → Privacy & Security → Open Anyway** after attempting to open the app.

For your own trusted internal build, if macOS still reports it as damaged, first copy it to `/Applications` and verify the complete signature. Only if that succeeds, remove the download quarantine from this specific app and open it:

```sh
codesign --verify --deep --strict --verbose=2 "/Applications/BAPS AV Scheduler.app" &&
  xattr -dr com.apple.quarantine "/Applications/BAPS AV Scheduler.app" &&
  open "/Applications/BAPS AV Scheduler.app"
```

If signature verification fails, stop and replace the app with a newly verified build. Clearing quarantine does not repair a bad signature. For distribution without these manual steps, configure Developer ID signing and notarization below.

## 4. Create a versioned draft release

After a successful test build, use a clean checkout with your reviewed changes committed. For example, to release `0.2.0`:

```sh
git switch main
git pull --ff-only
npm version 0.2.0 --no-git-tag-version
git add package.json package-lock.json
git commit -m "Release 0.2.0"
git tag v0.2.0
git push origin main
git push origin v0.2.0
```

The tag must exactly match `v` plus the `package.json` version. A mismatched tag fails before packaging. Choose a version that has not already been released.

Pushing `v0.2.0` starts all three builds. After **all three** succeed, GitHub creates a **draft** at <https://github.com/theNoobCoder0x01/av-scheduler-fe/releases> with the installers and checksums. Review the notes and test the downloads, then manually click **Publish release** when ready. Re-running the workflow can replace assets on an existing draft, but it refuses to replace assets on a published release.

Normal branch pushes do not start this installer workflow. Use the manual button for development builds and version tags for draft releases. Automatic application updates are not configured; users install the downloaded version manually.

## Optional: certificate signing

Skip this section for your first internal build. The workflow keeps signing credentials out of unsigned build steps. Choosing signed builds without the required secrets fails clearly rather than silently falling back to unsigned installers.

Add secrets under **Settings → Secrets and variables → Actions → Secrets → New repository secret**. Never put certificate files or passwords in Git.

### macOS

You need an Apple Developer membership and a **Developer ID Application** certificate with its private key, exported from Keychain Access as a password-protected `.p12`. You also need credentials for Apple's notarization service.

On your Mac, copy the certificate's base64 contents to the clipboard without printing them:

```sh
base64 -i /absolute/path/to/developer-id.p12 | pbcopy
```

Create these secrets:

| Secret | Value |
| --- | --- |
| `MAC_CSC_LINK` | Base64 contents of the `.p12` certificate |
| `MAC_CSC_KEY_PASSWORD` | The certificate export password |
| `APPLE_ID` | Your Apple Developer account email |
| `APPLE_APP_SPECIFIC_PASSWORD` | An app-specific password generated for your Apple Account |
| `APPLE_TEAM_ID` | Your Apple Developer Team ID |

The workflow maps the first two values to electron-builder's `CSC_LINK` and `CSC_KEY_PASSWORD`. Signed Mac builds use hardened runtime and request notarization. Apple's API-key authentication is another supported approach, but this workflow currently uses the account/app-specific-password method.

### Windows

For an existing exportable Authenticode certificate/private key in a password-protected `.pfx`, create:

| Secret | Value |
| --- | --- |
| `WIN_CSC_LINK` | Base64 contents of the `.pfx` certificate |
| `WIN_CSC_KEY_PASSWORD` | The certificate export password |

This initial workflow supports file-based Windows signing. If your certificate provider uses a hardware token or cloud signing service, its signing integration must be configured separately; those cannot be replaced by an arbitrary `.pfx` file. Code signing does not guarantee immediate SmartScreen reputation.

### Enable signed builds

The manual checkbox enables signing for **both Windows and macOS**, so configure both platforms' secrets first. Then run the workflow with signing checked.

Once that succeeds, add the repository **variable** `RELEASE_SIGNING_ENABLED` with value `true` under **Settings → Secrets and variables → Actions → Variables**. Subsequent version-tag builds will request signing. Without that variable, tagged builds remain unsigned/ad-hoc test builds. The variable is not a secret.

## Local builds

Use Node.js from `.nvmrc` and install dependencies:

```sh
nvm install
nvm use
npm ci
npm test
npm run electron:build-mac
```

Installers go to `release/`; compiled server/Electron code goes to `dist/`; the static frontend goes to `out/`. The local Mac build defaults to the host CPU architecture. On Windows, use `npm run electron:build-win` for x64. GitHub's native Windows build is the supported automated path; cross-building from macOS is not verified by this setup.

For explicit packaging after compilation:

```sh
npm run build:prepare
npm run package:mac -- arm64
npm run verify:package -- mac
```

Pass `--signed` after the architecture only when the signing environment variables are set. `npm run build:clean` removes compilation output; `npm run build:clean-all` also removes old installers. Local builds retain old installers unless explicitly cleaned, so check the version and filename before sharing a download.

## References

- [GitHub Actions runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
- [Downloading workflow artifacts](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts)
- [electron-builder cross-platform builds](https://www.electron.build/v26/docs/features/multi-platform-build/)
- [macOS signing](https://www.electron.build/v26/docs/features/code-signing/code-signing-mac/)
- [Notarization](https://www.electron.build/v26/docs/features/code-signing/notarization/)
