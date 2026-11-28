# GitHub source release — maintainer procedure

**HOLD: this procedure does not authorize publication.** The prepared version is 1.0.0. Do not publish from the development or verification workspace. Use the clean release-candidate directory, with only the reviewed intended public files. The working app, secrets and existing Docker volumes remain untouched.

## One final preflight

Apply the final metadata/docs patch to the clean release candidate, not the running application. Copy only the owner-tested E2E lockfile if needed. In Windows PowerShell:

```powershell
Set-Location C:\ledgerly\ledgerly-release-candidate
if (!(Test-Path .\e2e\package-lock.json)) {
    Copy-Item C:\ledgerly\ledgerly\e2e\package-lock.json .\e2e\package-lock.json
}
node -e "const a=require('./package.json'),b=require('./package-lock.json'),e=require('./e2e/package.json'),l=require('./e2e/package-lock.json');if(a.version!=='1.0.0'||b.version!==a.version||b.packages[''].version!==a.version||a.private!==true||a.license!=='AGPL-3.0-only'||b.packages[''].license!==a.license||e.devDependencies['@playwright/test']!=='1.60.0'||l.packages[''].devDependencies['@playwright/test']!=='1.60.0'||l.packages['node_modules/@playwright/test'].version!=='1.60.0')process.exit(1);console.log('Version and lock metadata OK')"
if ($LASTEXITCODE -ne 0) { throw 'Version/lock verification failed' }
gitleaks dir --redact=100 .
if ($LASTEXITCODE -ne 0) { throw 'Secret scan failed; review privately' }
```

Review the full intended public file list, including the copied lockfile. No private env except .env.example, data, reports, caches, dependencies or private documents. Do not run builds in this directory.

Verify the exact upstream schema once using a temporary file outside the candidate (the source is not modified):

```powershell
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('ledgerly-schema-' + [guid]::NewGuid() + '.yaml')
try {
    Invoke-WebRequest -UseBasicParsing -ErrorAction Stop -Uri 'https://raw.githubusercontent.com/firefly-iii/api-docs/v6.7.8/dist/firefly-iii-v6.7.8-v1.yaml' -OutFile $tmp
    $match = (Get-FileHash $tmp -Algorithm SHA256).Hash -eq (Get-FileHash .\lib\firefly\generated\firefly-v6.7.8.yaml -Algorithm SHA256).Hash
    "Upstream schema exact match: $match"
    if (!$match) { throw 'Schema differs; review the diff and record provenance/modifications before release.' }
} finally {
    if (Test-Path $tmp) { Remove-Item -LiteralPath $tmp }
}
```

Complete the source-only attribution/ownership review in THIRD-PARTY-NOTICES.md, including the vendored schema and generated files and any copied UI code. The full AGPL text and shadcn MIT notice are included; installed dependency binaries and prebuilt images are outside this publication. Verify required notices for actual redistributed source. If an obligation is unresolved, keep HOLD; obtain legal advice if needed.

Reuse existing local evidence: record the `Application check exit codes` line (typecheck, lint, test, build) and final verification exit, and confirm the production and live manual checklist in RELEASE-CHECKLIST.md. If the terminal output is unavailable, run `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` once in the separate verification workspace, checking each exit code, not in the candidate. No need to rerun Chromium or screenshots solely for this patch. If clean Docker startup has not been verified, follow the README production acceptance steps from the verification workspace against the disposable backend only. Do not mark unrun checks passed.

## GitHub publication (only after gate clearance and separate explicit approval)

Create an empty repository named `ledgerly` in your own GitHub account, initially private if preferred. Do not select GitHub-generated README, .gitignore or license; these files already exist. A source release is not a live deployed application. See [GitHub’s guide](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github).

Only after approval, from the clean candidate (replace YOUR_GITHUB_USERNAME with your account name):

```powershell
git init -b main
git add --all
git diff --cached --stat
git ls-files
```

Review staged files and author identity locally. Do not commit if any unexpected file appears. Record the completed gate and final release notes, stage the reviewed changes, and rescan the intended public tree. Then, and only with approval, commit and push:

```powershell
git commit -m "Initial Ledgerly v1.0.0 source release"
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/ledgerly.git
git push -u origin main
```

Authenticate through Git's normal credential flow; never paste a credential into a command or chat. Confirm the remote repository, its contents and privacy settings. With publication authorization, make the repo public if it was private and create a GitHub Release targeting the reviewed commit, tag `v1.0.0`, title `Ledgerly v1.0.0`. Use the reviewed RELEASE-NOTES.md (remove draft marker after clearance). Do not attach the private handoff archives, any .env, or prebuilt Docker image. GitHub supplies source archives automatically. No npm publication is intended.
