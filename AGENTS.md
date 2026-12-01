# Architecture decisions
- Keep comparison-link fallback and flight-offer presentation in shared frontend modules so preview and saved alerts display consistent results when API links are missing.
- Keep airline preference filtering in form state only, because it changes the displayed results without changing stored alert rules.
- Centralize edge-function offer compatibility and price summaries in a pure selection module, shared by search and alert processing, to prevent display-only fallbacks from entering notifications or history.
- Reserve SerpApi requests through a service-role-only atomic database RPC; fail closed when quota storage is unavailable so parallel workers cannot overspend.
- Keep hotel workflows on a separate visibility-gated page and share SiteHeader across pages to preserve flight monitoring isolation.
- Hotel edge functions come from Daniel's "Kit Alerta de Hotéis" artifact (verify-hotel-site, check-hotel-prices); the hourly cron path stays gated by app_settings.hoteis_liberado and the UI by HOTEIS_LIBERADO.
- Read hotel sites at most 4 times per hotel per day and respect robots.txt; never invent hotel prices (official sites give links/promos, numeric prices only from Xotelo).
- Keep the /gerencia admin page restricted to daniel.abukater@gmail.com: the UI check is cosmetic; every admin action goes through security-definer RPCs that call public.admin_is_admin() (SQL in docs/sql/gerencia_admin.sql). Passwords are never shown (only hashes exist); admins send reset links instead.
