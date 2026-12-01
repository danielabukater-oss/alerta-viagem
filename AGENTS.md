# Architecture decisions
- Keep comparison-link fallback and flight-offer presentation in shared frontend modules so preview and saved alerts display consistent results when API links are missing.
- Keep airline preference filtering in form state only, because it changes the displayed results without changing stored alert rules.
- Centralize edge-function offer compatibility and price summaries in a pure selection module, shared by search and alert processing, to prevent display-only fallbacks from entering notifications or history.
- Reserve SerpApi requests through a service-role-only atomic database RPC; fail closed when quota storage is unavailable so parallel workers cannot overspend.
- Keep hotel workflows on a separate visibility-gated page and share SiteHeader across pages to preserve flight monitoring isolation.
- Keep hotel edge-function rules pure in supabase/functions/_shared (hotelWeb.ts, hotelPrices.ts) and test them with tsx in tests/; Deno-only code (fetch limits, Supabase, notifications) stays in _shared/hotelFetch.ts and the function folders.
- Read hotel sites only through lerPaginaHotel, which enforces robots.txt and the 4-pages-per-hotel-per-day log, so preview, manual refresh and the hourly cron share one budget.
- Never invent hotel prices: official sites return booking links and promo text only; numeric prices come from Xotelo (BRL only) and external search links stay price-less.
