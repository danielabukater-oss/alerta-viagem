# Architecture decisions
- Keep comparison-link fallback and flight-offer presentation in shared frontend modules so preview and saved alerts display consistent results when API links are missing.
- Keep airline preference filtering in form state only, because it changes the displayed results without changing stored alert rules.
