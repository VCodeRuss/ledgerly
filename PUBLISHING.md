# Publishing Ledgerly

Maintainer notes. Work in the cloned repository, not a directory holding live configuration. Do not commit private `.env` files or financial records. No registry credentials are needed in the source tree.

## Publish a version

Update the app version in `package.json` and the matching root entries in `package-lock.json`, refresh the dependency inventory from that lockfile, update the changelog and README, and commit the reviewed changes. For v1.2.0, run `node scripts/prepare-release-1.2.0.mjs` from the repository root; it preserves resolved dependency entries. Complete the release checklist before pushing. The Docker workflow only runs on stable `vMAJOR.MINOR.PATCH` tags that match the app version. For the first image release, finish the image-install README before pushing the tag.

```powershell
git push origin main
git tag -a v1.2.0 -m "Ledgerly v1.2.0"
git push origin v1.2.0
```

Watch [Actions](https://github.com/VCodeRuss/ledgerly/actions). The workflow builds AMD64 and ARM64 from the tagged source and publishes `ghcr.io/vcoderuss/ledgerly:1.2.0`, `:1.2`, and `:latest` with the repository's automatic `GITHUB_TOKEN`. Use versioned tags for installations; publish newer stable releases in order so `latest` stays current. Do not move a released version tag; use a new patch version for fixes.

## First package setup

Open the [account's Packages page](https://github.com/VCodeRuss?tab=packages), select `ledgerly`, and open Package settings. The workflow and OCI source label should connect it to `VCodeRuss/ledgerly`. If not, use Connect repository on the package page; if needed, grant the repository write access under Manage Actions access. To allow anonymous pulls, set the package visibility to Public in Package settings. A public package cannot be made private again. The source repository's visibility is separate.

After the workflow succeeds and the package is public:

```powershell
docker logout ghcr.io
docker pull ghcr.io/vcoderuss/ledgerly:1.2.0
docker buildx imagetools inspect ghcr.io/vcoderuss/ledgerly:1.2.0
```

The manifest should contain `linux/amd64` and `linux/arm64` (it may also contain attestation manifests). Follow the README from an empty directory to test connection and restart against a disposable Firefly III installation. Create a GitHub Release for the same tag with the changelog entry once the installation works.

Keep source, build instructions and third-party notices available for the matching image revision. See [third-party notices](THIRD-PARTY-NOTICES.md). Update dependencies and rebuild new releases when relevant security fixes become available.

## v1.4.0 verified-image promotion exception

The automatic tag workflow intentionally skips `v1.4.0`. For this release the maintainer builds each Linux platform from the isolated, manifest-pinned final candidate, verifies the exact local image IDs and source inventories, and only after explicit owner publication approval pushes those two images and creates the multi-platform version/minor/latest manifest from their registry manifest digests. Do not rebuild the images as part of tagging, or move a published version tag. Publish the matching source revision and platform-specific `SOURCE-PACKAGES.json` records with the release, preserve source access for distributed covered components, and verify the registry manifests and image config digests. Disclose that ARM64 execution on an emulated host is not native ARM64 hardware testing. The normal tag workflow remains unchanged for other versions.

## v1.4.1 verified-image promotion

The tag workflow also skips `v1.4.1`. Follow the verified-image promotion procedure above only after current candidate, per-platform source indexes, vulnerability review and publication authorization are complete. No rebuild on tag; no source delivery or registry verification waiver.
