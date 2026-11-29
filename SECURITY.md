# Security policy

Ledgerly is an independent frontend for an existing Firefly III server. It is not an official Firefly III application.

## Supported versions

Security fixes are intended for the latest stable Ledgerly release. Older releases may not receive backports. The tested Firefly III baseline is 6.7.8; this is not a promise of security support for Firefly III itself.

## Reporting a vulnerability

Use the repository's [Security advisories](https://github.com/vincetadeo/ledgerly/security/advisories) page and select **Report a vulnerability** if private vulnerability reporting is available. If it is not enabled, open an issue asking for a private reporting channel, without including any vulnerability details. Do not post exploit details, credentials or financial information in public issues.

Include the Ledgerly version or image digest, Firefly III version, affected component, impact and steps using synthetic data only. Redact cookies, authorization headers, access tokens, session keys, private URLs, names and account records. Never attach a real database, `.env`, browser trace or unredacted log. For a vulnerability in Firefly III itself, use the upstream project's security reporting process.

There is no guaranteed response time. Please allow the maintainer a reasonable opportunity to investigate and fix an issue before public disclosure.

## Safe deployment

Use a supported and patched Firefly III instance, keep its native backups, use a unique persistent Ledgerly session secret, and use HTTPS outside loopback. Keep the backend and database off public networks unless explicitly required and secured. Start by testing with disposable data. See the [README](README.md) for configuration and security guidance.
