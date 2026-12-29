# Releasing `motionmind` to npm

The npm package is `studio/`. A release is: a version bump with its CHANGELOG section, a `Release X.Y.Z` commit on
`main`, a `vX.Y.Z` tag, and `npm publish` of a tarball built **from a clean clone in a neutral folder**.

Why a clean clone in a neutral folder: the package ships the Studio's `.next/` build, and Next.js writes the absolute
path it was built in into `.next/required-server-files.json`. Built in your checkout, that path carries your user
name and folder layout to everyone who installs the package (0.3.2 shipped one). Built in `/tmp/motionmind-release`,
it carries only that.

## Before you start

- `npm whoami` prints an account listed by `npm owner ls motionmind`. A `401` means the saved token expired: run
  `npm logout && npm login` (have your 2FA code ready). Publishing with a dead token fails with a misleading `E404`.
- `gh auth status` is logged in to GitHub.
- The changes are merged, or in the pull request you will merge, and CI is green except where noted.
- `cd studio && npm run build` passes locally. If `next build` stops with `SecurityFatalError`, the installed Next.js
  has a known advisory: move to the latest patch (`npm i next@<latest 16.x> --save-exact`) before releasing, because
  `npm publish` runs the same build.

**Pick the version** (semver, as `npm version` understands it): `patch` for fixes only, `minor` for new features or
behaviour (most releases), `major` for breaking changes to the CLI, the store format or the skill's contract.

## 1. Bump the version (in the hub)

Changes are made in the hub and exported to the public repo, so the version lives there too.

```bash
cd studio
npm version X.Y.Z --no-git-tag-version      # package.json + package-lock.json
cd ..
```

In `CHANGELOG.md`, rename `## Unreleased` to `## X.Y.Z` (keep the text; add a line for anything not yet listed, such
as a dependency bump). Then check everything once more:

```bash
cd studio && npm run typecheck && npm test && npm run build && cd ..
```

## 2. Export and commit

```bash
python3 scripts/export_oss.py ../motionmind-oss     # must end with "Ekspor OK … private_terms bersih"
cd ../motionmind-oss
git switch <your branch>                            # or: git switch -c release/X.Y.Z
git add -A && git status --short                    # only studio/, docs/, README.md, CHANGELOG.md, … — never projects/ or registry.json
git commit -m "Release X.Y.Z: <one line, as in the CHANGELOG>"
git push -u origin HEAD
```

Merge the pull request once CI is green (`gh pr checks --watch`, then `gh pr merge --merge`).

## 3. Tag `main`

```bash
git switch main && git pull
git show HEAD:studio/package.json | grep '"version"'   # must say X.Y.Z — if not, the Release commit is not on main yet
git tag vX.Y.Z && git push origin vX.Y.Z
```

## 4. Build the tarball from a clean clone

```bash
rm -rf /tmp/motionmind-release
git clone --depth 1 --branch vX.Y.Z https://github.com/Motion-Minds/motionmind-video.git /tmp/motionmind-release
cd /tmp/motionmind-release/studio
npm ci
TGZ=$(npm pack --silent | tail -1); echo $TGZ      # runs prepack (README.npm.md → README.md, LICENSE, NOTICE, build)
[[ $TGZ == motionmind-X.Y.Z.tgz ]] || echo "STOP: packed $TGZ, not X.Y.Z — the tag points at the wrong commit"
```

## 5. Check the tarball

```bash
rm -rf /tmp/mm-pack && mkdir /tmp/mm-pack && tar -xzf "$TGZ" -C /tmp/mm-pack || echo "STOP: could not unpack $TGZ"
[[ -f /tmp/mm-pack/package/package.json ]] && { grep -rIlF "$HOME" /tmp/mm-pack && echo "STOP: your home folder is in the package" || echo "no local paths"; }
node /tmp/mm-pack/package/bin/motionmind.mjs --version     # X.Y.Z
ls /tmp/mm-pack/package/.next/BUILD_ID /tmp/mm-pack/package/dist/cli/main.js
```

Stop on any surprise: nothing is public yet.

## 6. Publish

```bash
npm publish "./$TGZ"                                # publishes exactly the tarball you checked
npm view motionmind version                         # X.Y.Z
```

`npm publish <tarball>` does not rebuild. Running a plain `npm publish` instead would build again (fine, but then the
checked tarball is not the published one).

## 7. GitHub release and a smoke test

```bash
gh release create vX.Y.Z --title "X.Y.Z" --notes "See CHANGELOG.md: https://github.com/Motion-Minds/motionmind-video/blob/main/CHANGELOG.md"
cd /tmp                                             # not inside the clone: there npx runs the local package, not npm's
npx -y motionmind@X.Y.Z --version
npx -y motionmind@X.Y.Z setup /tmp/mm-smoke --no-hyperframes-skill && rm -rf /tmp/mm-smoke
```

Update your own install with `npm i -g motionmind@latest`.

## If something goes wrong

- **Published a broken version:** do not unpublish (npm blocks reusing the number); fix and release `X.Y.(Z+1)`, and
  `npm deprecate motionmind@X.Y.Z "Broken, use X.Y.(Z+1)"`.
- **Tagged the wrong commit** (step 4 packs an older version): before publishing,
  `git tag -d vX.Y.Z && git push origin :refs/tags/vX.Y.Z`, get the Release commit onto `main`, then tag again.
- **CI build red only because of a Next.js advisory:** that blocks `npm pack` too; upgrade Next.js first (see above).
