# StudyArchive

StudyArchive is an academic resource library built to make course materials easier to find and share. It began as a student-facing project at Glorious Vision University in Nigeria. Instead of searching for separate copies of past questions, lecture notes, textbooks and other resources, students can browse by academic structure, search by course and contribute materials in one place.

This repository is the open-source code release, separate from the running university deployment. It does not include student accounts, uploaded documents, production credentials or production database contents. The institution-specific branding and seed colleges reflect the project's original setting; adapt them for your institution.

## Features

- Browse by college, department, level and course.
- Search for courses and resources, including approximate matches.
- Upload PDFs, images, Word documents and PowerPoint files; view supported documents in a browser and download resources.
- Moderation tools for administrators, reports, resource management and operational metrics.
- Duplicate detection, upload limits and scheduled cleanup.

Only upload learning materials you have permission to share. The software license does not grant rights to third-party course materials, institution branding, fonts, or other separately licensed assets.

## Architecture

| Component | Technology |
| --- | --- |
| Frontend | Next.js 15, React 19, TypeScript, Tailwind CSS 4 |
| API | Node.js, Express, TypeScript |
| Database | PostgreSQL via Supabase (SQL migrations) |
| File storage | S3-compatible object storage, such as Cloudflare R2 |
| Document viewer | PDF.js and image-based reading |

## Run locally

Use Node.js 24, npm, a development PostgreSQL database (or a separate Supabase development project), and a private S3-compatible storage bucket.

1. Install workspace dependencies from the repository root:

   ```sh
   npm ci
   ```

2. Apply the SQL migrations in `supabase/migrations` in numerical order. For the original university's five colleges, optionally run `supabase/seed.colleges.sql`. The `supabase/seed.sample.sql` file contains placeholder local development data only. Adjust the college seed and institution-specific presentation for another deployment.

3. Copy the example configuration files:

   **PowerShell**

   ```powershell
   Copy-Item apps/api/.env.example apps/api/.env
   Copy-Item apps/web/.env.example apps/web/.env.local
   ```

   **macOS/Linux**

   ```sh
   cp apps/api/.env.example apps/api/.env
   cp apps/web/.env.example apps/web/.env.local
   ```

   Set the database connection, distinct randomly generated secrets, storage configuration, and local API URL. Keep all real values out of Git.

4. Configure the private storage bucket to allow signed uploads and reads from your own web origin. Grant the API only the permissions it needs.

5. Create an initial local administrator. Use an email you control; the command prompts for the password.

   ```sh
   npm run admin:create -- admin@example.com
   ```

6. Start the API and web development servers in separate terminals:

   ```sh
   npm run dev:api
   npm run dev:web
   ```

   Visit http://localhost:3000. The local API listens on port 4000 by default.

## Checks

```sh
npm run typecheck
npm test
npm run build
```

The API test suite uses an isolated database and test storage. Tests may download or start an embedded PostgreSQL server depending on your environment. Never point tests or development environments at a live student database.

## Production deployment

The included `vercel.json` describes a two-service Vercel deployment: a Next.js frontend and an Express backend. Use independent preview and production databases, storage buckets and secrets. Complete the migration, credential, storage, CORS and privacy review before allowing real uploads.

For deployments accepting public student uploads, configure appropriate malware scanning, access controls, monitoring and a data retention policy. The included optional ClamAV integration requires a compatible external scanner; it is not automatically active in serverless deployments.

Do not store real credentials or live student records in this repository.

## Contributing

Contributions that improve accessibility, low-bandwidth experiences, academic resource discovery, moderation, security or institutional configurability are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for guidance and [SECURITY.md](SECURITY.md) for responsible reporting.

## License

The original StudyArchive software is released under the [MIT License](LICENSE). Third-party dependencies and assets remain under their respective licenses.
