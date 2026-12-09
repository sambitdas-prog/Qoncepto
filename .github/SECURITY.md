# Security Policy — Qoncepto

## Supported Versions

Only the latest deployment from the `main` branch is actively supported with security updates.

## Reporting a Vulnerability

**Do not open public GitHub issues for security vulnerabilities.**

If you discover a security issue (authentication bypass, RLS misconfiguration, secret exposure, DRM/media leak, XSS/CSRF/SSRF, or dependency vulnerability), please report it privately:

1. **GitHub Private Vulnerability Reporting** (if enabled under the repository's **Security** tab), or
2. **Email**: `qoncepto.edutech@gmail.com` with the subject `[SECURITY] <brief description>`.

Please include:
- A clear description of the vulnerability and its impact
- Reproduction steps or proof of concept
- Affected files, endpoints, or commit SHA (if known)

## Response Targets

- **Acknowledgement**: within 48 hours
- **Triage & severity assessment**: within 5 business days
- **Remediation**: prioritized by severity (Critical/High patched immediately)

## Internal Developer Security Rules

- Never commit `.env`, `.dev.vars`, API keys, or service-role credentials.
- Never prefix server-only secrets (`SUPABASE_SERVICE_ROLE_KEY`, `DRM_SIGNING_SECRET`, `MEDIA_SIGNING_SECRET`, `R2_SECRET_ACCESS_KEY`) with `NEXT_PUBLIC_`.
- All changes to `/supabase/migrations/`, `/src/middleware.ts`, `/src/lib/security/`, `/src/lib/auth/`, `/workers/`, and `/.github/` require security-owner review.
- Rotate any credential immediately if it is accidentally pushed to git history (rewriting history alone is not sufficient).
