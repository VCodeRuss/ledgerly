# Firefly III API schema and generated artifacts

Upstream: Firefly III API documentation, v6.7.8, REST API v1. The vendored schema's `info.license` declares AGPLv3 and identifies James Cole as the upstream contact. Preserve all upstream copyright and attribution notices. The exact tagged [upstream LICENSE](https://github.com/firefly-iii/api-docs/blob/v6.7.8/LICENSE) is GNU AGPL version 3; the complete version 3 license text is also provided at the repository root in [LICENSE](../../../LICENSE). This attribution does not change upstream license terms.

- Source schema: https://raw.githubusercontent.com/firefly-iii/api-docs/v6.7.8/dist/firefly-iii-v6.7.8-v1.yaml
- `firefly-v6.7.8.yaml`: supplied vendored schema; unchanged by the licensing patch. A fresh byte-for-byte comparison to the upstream download was not possible in the authoring environment.
- `schema.d.ts`: TypeScript declarations generated from the schema by `openapi-typescript`.
- `operations.json`: Ledgerly-specific generated operation selection from the schema. The generator filters operations using local project rules. The exact dates of the original generation/modification are not verified; these notes were added 28 November 2026.

Treat the generated artifacts as subject to the upstream AGPL obligations where applicable. Retain the vendored schema, generator and build scripts as part of the source release. Ledgerly does not distribute or modify the Firefly III server itself.

To regenerate from the retained local schema, from the project root with locked dependencies installed:

```powershell
npm run api:generate -- lib/firefly/generated/firefly-v6.7.8.yaml
```

Regeneration is not required for this licensing patch and was not run. Review any generated diff before accepting it.

SHA-256 of supplied files at licensing review (not a claim of upstream hash verification):

- `firefly-v6.7.8.yaml`: `23f36fee176859dfff5c99483d2c913798fdabd44a5b8babdaf48df85e6e9d42`
- `schema.d.ts`: `5619cf365bad151c0fe8df4a75eaef67ea5c81225b3bde9818a9e408a577367f`
- `operations.json`: `7cf63a35a402ecf85252d2b1d0c0df1318552dd94ac728b1f6d0dcd007b22ccb`
