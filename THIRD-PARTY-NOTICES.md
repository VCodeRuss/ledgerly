# Third-party notices

Ledgerly’s original code is licensed under `AGPL-3.0-only`. See [LICENSE](LICENSE) and [COPYRIGHT.md](COPYRIGHT.md). Third-party material retains its own applicable license terms. Retain all upstream notices and full required license texts in the distributed source and image.

## Redistributed Firefly III material

- Firefly III, James Cole and contributors: [upstream license](https://github.com/firefly-iii/firefly-iii/blob/main/LICENSE) (GNU AGPL v3; upstream terms govern). The Firefly server itself is installed separately and not included in the Ledgerly production image.
- `lib/firefly/generated/firefly-v6.7.8.yaml`: vendored upstream API v1 schema. Its `info.license` explicitly declares AGPLv3; the [api-docs repository](https://github.com/firefly-iii/api-docs) also declares AGPL-3.0. Exact schema URL is in `scripts/generate-api.mjs`: https://raw.githubusercontent.com/firefly-iii/api-docs/v6.7.8/dist/firefly-iii-v6.7.8-v1.yaml . The [exact tagged license](https://github.com/firefly-iii/api-docs/blob/v6.7.8/LICENSE) is GNU AGPL version 3. The full version 3 license is included at the root; the [provenance record](lib/firefly/generated/UPSTREAM.md) identifies supplied files and local generation. The maintainer reported a successful upstream schema comparison before the 1.0.0 source release.
- `lib/firefly/generated/schema.d.ts` and `operations.json`: generated from that schema, using `scripts/generate-api.mjs` with local operation selection. Upstream license terms continue to apply to covered material.
- Official documentation links in README point to Firefly III's own guides; do not bundle full upstream docs without separately checking their terms.

## Direct dependencies and source assets

The machine-readable [lockfile inventory](docs/dependency-license-inventory.csv) lists the root lockfile package entries (including build, optional and transitive dependencies), exact versions, declared licenses and dev/optional flags. These are metadata, not audited license texts or a map of actual runtime redistribution. Regenerate this inventory from the actual root lockfile when preparing a release. Key dependency families:

| Material | Declared / upstream license | Review action |
|---|---|---|
| Next.js, React, React DOM, React Is, TanStack Query/Virtual, decimal.js, Recharts, React Hook Form, Zod, openapi-fetch, clsx, tailwind-merge, tw-animate-css | MIT | Retain copyright/license notices; inspect bundled/transitive code. |
| class-variance-authority | Apache-2.0 | Preserve license and any required NOTICE, identify modifications if applicable. |
| Lucide React | ISC | Preserve applicable copyright and permission text, including any upstream icon attribution. |
| Geist font package | SIL OPEN FONT LICENSE (lockfile wording) | Verify actual OFL text and reserved-name conditions, include license with distributed font assets. |
| shadcn/ui | MIT ([upstream license](https://github.com/shadcn-ui/ui/blob/main/LICENSE.md), Copyright (c) 2023 shadcn) | Review copied/adapted UI source in addition to the CLI package; the original MIT notice is included at [licenses/shadcn-ui-MIT.txt](licenses/shadcn-ui-MIT.txt). Review copied components for any additional notices. |
| Playwright test tool | Apache-2.0 ([upstream license](https://github.com/microsoft/playwright/blob/main/LICENSE)) | Review installed 1.60.0 and its transitive packages using owner's separate lockfile; test browser not shipped in app image. |
| Node.js and Debian base | Multiple licenses ([official image](https://hub.docker.com/_/node), [Node.js license](https://github.com/nodejs/node/blob/main/LICENSE)) | If redistributing image, inspect actual base digest, installed OS package copyright files, runtime Node and bundled code; preserve terms and satisfy corresponding-source requirements where applicable. |

The root lockfile includes LGPL-3.0-or-later libvips platform packages, combined Apache/LGPL/MIT sharp binaries, MPL-2.0 lightningcss variants and axe-core, BlueOak-1.0.0 packages, and other permissive/mixed licenses. Platform-specific optional packages may not be present in the target runtime. The actual standalone image, static client bundles, build tool outputs and copied assets must be checked; a dev-only or optional flag does not establish non-redistribution.

## Container images and corresponding source

Images are built from tagged source at [github.com/VCodeRuss/ledgerly](https://github.com/VCodeRuss/ledgerly). The OCI source and revision labels identify the matching source. The Dockerfile and locked app dependencies are in that repository. Keep the full required notices and corresponding source available for redistributed code, including applicable dependency and OS source; a repository link alone does not cover every third-party binary. For modified network deployments, provide corresponding source access as required by AGPLv3.

The hardened runtime uses Debian 13 (`debian:trixie-slim`) and copies Node 22 and its license from the matching official Node build stage. npm and Yarn are not copied. Debian's existing copyright files remain under `/usr/share/doc/`. The image includes project license and copyright, Firefly API provenance, shadcn MIT notice, Node LICENSE, and collected npm notices/inventory under `/usr/share/doc/ledgerly/`. The npm collector includes build-time packages as well as runtime dependencies, and collects available notice files rather than inferring missing licenses. This inventory is not a complete review of the redistributed binaries or client bundles. Exact image license/source review has not been independently confirmed.


## v1.4.0 runtime-specific notices

The [runtime notice and source index](licenses/runtime-v1.4.0/SOURCE-INDEX.md) records exact upstream notices, attribution limitations and source access instructions. Ledgerly does not use Next.js image optimization; it is disabled, and Sharp and its native libvips packages are pruned from standalone output before runtime copying. Build dependencies remain locked. Historical Sharp notices and source material are retained as reference, not a claim that its binary is distributed in the corrected image. Each built image contains `/usr/share/doc/ledgerly/SOURCE-PACKAGES.json`, listing its actual Node version and Debian source package versions and source locators. Preserve matching source and build inputs and equivalent no-charge source access alongside the distributed image. This is not a legal-clearance claim.
