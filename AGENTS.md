# Architecture decisions
- Keep comparison-link fallback and flight-offer presentation in shared frontend modules so preview and saved alerts display consistent results when API links are missing.
- Keep airline preference filtering in form state only, because it changes the displayed results without changing stored alert rules.
- Centralize edge-function offer compatibility and price summaries in a pure selection module, shared by search and alert processing, to prevent display-only fallbacks from entering notifications or history.
- Reserve SerpApi requests through a service-role-only atomic database RPC; fail closed when quota storage is unavailable so parallel workers cannot overspend.
- Keep hotel workflows on a separate visibility-gated page and share SiteHeader across pages to preserve flight monitoring isolation.
