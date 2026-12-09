## Summary

<!-- Briefly describe what this PR changes and why. -->

## Type of Change

- [ ] Feature
- [ ] Bug fix
- [ ] Security hardening
- [ ] Database migration (Supabase / RLS)
- [ ] Infrastructure / CI / Dependencies

## Security & Architecture Checklist

- [ ] No secrets, API keys, `.env`, or `.dev.vars` files are included
- [ ] No server-only secrets are exposed via `NEXT_PUBLIC_*` or client components (`"use client"`)
- [ ] Any new API route / Server Action enforces authentication and authorization (Zero-Trust DAL + RLS)
- [ ] Any new/modified Supabase migration preserves strict Row-Level Security (RLS) policies
- [ ] Input validation (Zod) is applied to all untrusted user input

## Verification

- [ ] `npx tsc --noEmit` passes
- [ ] `npm run lint` passes
- [ ] `npm test` passes
- [ ] Tested locally (describe steps or screenshots below)
