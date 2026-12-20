# Contributing to StudyArchive

Thank you for helping make academic resources more accessible.

## Before making a change

- For larger changes, open an issue to describe the problem and proposed approach.
- Work from your own local development configuration. Never use production student accounts, documents, credentials, storage or database records.
- Use synthetic examples and fixtures for testing.

## Development workflow

1. Fork the public repository and create a descriptive branch.
2. Install dependencies with `npm ci`, configure a separate development environment using the README, and make focused changes.
3. Run `npm run typecheck`, `npm test` and `npm run build` as applicable.
4. Open a pull request explaining the problem, your changes and what you tested.

Prioritize accessibility, mobile usability and low-bandwidth access. For new or changed API behavior, add relevant integration tests and ensure administrative features are correctly authorized. Keep changes readable and avoid submitting proprietary study materials.

By submitting a contribution, you agree that you have the right to contribute it and that it may be distributed under the repository's MIT license. Third-party materials must retain their original license and attribution.

For potential security vulnerabilities, see [SECURITY.md](SECURITY.md) rather than opening a public issue.
