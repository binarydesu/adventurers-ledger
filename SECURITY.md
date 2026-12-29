# Security

Each edition has its own threat model, protections and known limits:

- Server edition: [docs/server/SECURITY.md](docs/server/SECURITY.md)
- Static edition: [docs/static/SECURITY.md](docs/static/SECURITY.md)
- Hosted edition: [docs/hosted/SECURITY.md](docs/hosted/SECURITY.md)

All editions run the same API, the same rules and the same checks of homebrew. Read all three files before you
change `server/api.js`, `server/data` or `shared`.

## Versions with security updates

Only the newest version gets security updates.

## Report a vulnerability

Do not open a public issue for a security problem. Use the private "Report a vulnerability" function of
the repository (GitHub Security Advisories) or contact the maintainers directly. Include the edition, the version,
the steps to reproduce, and the effect.
