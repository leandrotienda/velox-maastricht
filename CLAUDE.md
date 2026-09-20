# Velox Maastricht - Project Guidelines

## Stack
- Next.js 15 (App Router, Turbopack)
- Tailwind CSS v4, TypeScript
- shadcn/ui components in `@/components/ui`
- jsPDF for evidence generation

## Architecture & Mission
- Autonomous stolen bike recovery engine for Maastricht.
- Visual feature extraction & weighted marketplace matching.
- Match Formula: Brand (20%) + Geo/Distance (15%) + Unique Visual Markers (65%).

## Rules for Claude Code
- Maintain strict TypeScript safety.
- Do not break existing shadcn/ui layout or jsPDF export in `src/app/page.tsx`.
- Keep API routes modular under `src/app/api/`.
- Always verify with `npm run build` after major code changes.
