# KanishQ Realty — 9-page website

HTML/CSS/JS website with a small Node.js and SQLite service for private floor-plan access and lead capture.

## Run locally
1. Use Node.js 22.13 or newer.
2. From the project folder run `npm start`.
3. Open `http://127.0.0.1:5501`.
4. Create an admin account with `npm run admin:create`.
5. Open `http://127.0.0.1:5501/admin/` to manage projects, media and enquiries.

The Node server is required for lead submission and protected documents. In development it listens on port 5501 on all interfaces; the existing VS Code Live Server on port 5500 automatically connects to port 5501 on the same hostname. On a phone, use the Mac's current LAN IP for both ports. Local CORS is restricted to matching loopback/private-network hosts on port 5500; no wildcard credentials are used. Allow Node through the macOS firewall if another device cannot reach port 5501. Other static hosts need the `kanishq-floorplan-api` meta setting to point to the API and the exact site origin to be included in `FLOORPLAN_ALLOWED_ORIGINS`. Opening HTML files directly cannot unlock documents. The VS Code Live Server settings exclude the private server and lead-data folders.

## Pages
index.html (Home), buy.html, rent.html, luxury.html, commercial.html,
property.html (opened from listing cards via `?id=`), about.html, contact.html,
and pearl-providence.html (Pearl Providence project details).
The KanishQ CMS is available at `/admin/` and is protected by server-side sessions.

## Folders
- css/global.css     design tokens, header, footer, buttons, glass, cards, forms
- css/pages.css      page-specific sections
- css/responsive.css tablet and mobile rules
- css/pearl-providence.css responsive styles scoped to the Pearl Providence page
- css/floorplan-gate.css shared locked preview and responsive lead form
- js/data.js         SAMPLE listings + contact numbers (edit/replace this first)
- js/listings.js     cards, filters, favourites, property page
- js/search.js       home search panel
- js/navigation.js   mobile menu, active link
- js/ui.js           form validation, tabs, lightbox, reveal animations
- js/floorplan-gate.js shared floor-plan gate, validation and unlock state
- js/pearl-providence.js Pearl Providence project sections and enquiry selectors
- server/            same-origin document access API, SQLite storage and private document registry
- assets/images/     supplied site imagery and illustrations; Pearl Providence page-ready image copies are in assets/images/pearl-providence/

## Pearl Providence
- The project is represented as one searchable Buy listing, with configuration-aware BHK, area and price matching. It is not split into invented unit listings.
- `pearl-providence.html` uses the supplied project images, floor-plan PDF and brochure. Optimized page images are copies in `assets/images/pearl-providence/`; the supplied originals are preserved.
- Supplied starting prices are shown only with their corresponding supplied areas. Confirm current prices and availability with the developer.
- The project enquiry form uses the existing front-end validation and WhatsApp demo flow; enquiries are not stored or sent to a website backend.
- Its floor plans and brochure are separately protected: the originals are stored outside the website root at `~/.kanishq-realty/private-documents/` and delivered only after a validated lead is saved.

## Floor-plan leads
- The unlock form collects name and mobile number, requires consent, and accepts an optional 2, 3 or 4 BHK preference. It does not collect email.
- `server/document-registry.js` maps property IDs and document IDs to files kept outside the public asset tree. Add future property's own documents to this registry and its `protectedDocuments` metadata in `js/data.js`; do not put protected source documents back under `assets/`.
- Successful submissions are stored in the private SQLite database at `~/.kanishq-realty/data/floorplan-leads.sqlite`. No PII is placed in browser storage or returned by the API. Both database and documents are outside the web root; set `FLOORPLAN_DB_PATH` and `FLOORPLAN_DOCUMENT_DIR` to private persistent storage on deployment.
- The project has no web admin dashboard. On the server, `npm run leads:list` displays stored leads in the terminal for an authorized machine user.
- The unlock session is an HttpOnly, SameSite cookie scoped to the property and expires server-side after 24 hours. Document URLs return 403 without that property's saved lead session.
- For production, run behind HTTPS, use persistent private storage for the SQLite database and documents, set `NODE_ENV=production`, `HOST=0.0.0.0`, `FLOORPLAN_DB_PATH`, `FLOORPLAN_DOCUMENT_DIR`, and configure `FLOORPLAN_ALLOWED_ORIGINS` to the exact HTTPS website origin. Do not deploy the site as static-only if documents must remain protected.

## Replacing sample data and images
- Edit `js/data.js`. Each listing has an `image` and `gallery`. A name with an extension (e.g. `luxury-villa-juhu.jpg`)
  loads that file from assets/images; a name without one loads the matching .svg illustration.
- Everything marked "sample", "illustrative" or "placeholder" must be replaced/verified before launch.
  Nothing about RERA, certifications, awards, client counts or years of experience is claimed.
- No email address was supplied, so none is shown (Contact page has a marked placeholder).

## Notes
- General contact forms validate in the browser, then offer a WhatsApp message with the details; they are not saved to the floor-plan lead database.
- Favourites are saved in the visitor's browser only.
- WhatsApp links: https://wa.me/917758973133 and https://wa.me/919619145043.
- Fonts (Montserrat, Inter) load from Google Fonts; system fonts are used if offline.
