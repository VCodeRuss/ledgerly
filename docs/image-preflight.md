# Container preflight — 1.0.1

Local Windows results reported by the maintainer on 29 November 2026:

| Check | Result |
|---|---|
| Fresh GitHub clone | Passed |
| Source and Git history Gitleaks scans | No leaks found |
| Hardened Docker image build | Completed |
| Trivy image secret scan | 0 findings reported |
| Critical / High / Medium / Low / Unknown | 0 / 52 / 85 / 81 / 13 package-level findings |
| High or critical findings with a fixed version listed | 0 |
| Runtime Node | v22.23.5 |
| Runtime UID | 1000 |
| Demo | 0 |
| Global npm present | false |

The remaining findings are largely Debian system packages, including util-linux, OpenSSL and SQLite. The 52 high findings correspond to 13 distinct CVE IDs in the supplied output. No listed fix does not imply no risk. No scanner exclusions were added. Rebuild when upstream fixes become available and review new findings. Keep Docker's default isolation and the non-root runtime.

Full image personal-information and license inventory review: not run / not confirmed. Hardened live backend login and restart: not confirmed; verify during the image-only quick start test. The previous source-release browser tests do not test the new registry image. Multi-platform CI build and public pull: not run.

For routine maintenance, build locally with `docker build --pull --target runtime -t ledgerly:preflight .` and scan with `trivy image --timeout 30m --scanners vuln,secret ledgerly:preflight`. Preserve the bundled notices and exact matching source for distributed images. No additional audit workflow is imposed here.
