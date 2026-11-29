# D-19 Device copy on shared PCs, D-20 Languages, D-21 One origin (PROPOSED, implemented)

- **D-19 (college IT / privacy adviser, needed before the pilot)**: while an exam is running the browser keeps the unsent answers and the exam text (no answer key, no token) in
  `localStorage` so a refresh or outage loses nothing. On shared lab computers the next user of the same browser profile could see that copy only if they also had the attempt id and a valid session;
  it is removed when the attempt ends and swept after 3 days. **Proposed default**: acceptable; use separate browser profiles or clear site data between sessions in labs.
  Alternative if the college objects: store nothing (an outage then loses unsent answers on a refresh).
- **D-20 (college sponsor, needed before the pilot)**: **English only** in R1. If Marathi/Hindi are required, an i18n pass over the strings (about 120) and a font check come first.
- **D-21 (technical lead)**: the app and the API are served from **one origin** through a reverse proxy (cookies are `SameSite=Strict`). A separate domain for the API is not supported.
- **Status**: defaults implemented, not signed.
