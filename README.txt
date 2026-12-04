KANISHQ REALTY — PEARL PROVIDENCE LAYOUT + CMS UPDATE
=====================================================

This update makes CMS-created project pages follow the same page structure and visual styling as the Pearl Providence reference page.

Files included (replace these exact files in the project):
  admin/js/admin.js
  admin/css/admin.css
  js/cms-project.js
  property.html
  css/pearl-providence.css

WHAT THIS UPDATE CHANGES
------------------------
1. CMS project editor now uses clearer labels and example placeholders.
2. The public CMS project page reuses the existing Pearl Providence visual layout.
3. Project facts (towers, land area, flats per floor, elevators) build the four highlight cards.
4. Configurations build the residence cards with sizes and starting-price labels.
5. Amenity images and project gallery images stay in their respective sections.
6. Floor-plan images can appear together with the protected Floor Plan PDF / Brochure unlock panel.
7. New PDF uploads are saved to the project immediately and stay in private storage.
8. Project documents and floor-plan images can be removed from a project before deleting the unused file in Media Library.
9. At a Glance is generated from the project details. SEO settings are not shown as public At a Glance rows.
10. The new PDF upload selector offers Floor Plan PDF, Project Brochure PDF and Project PDF. Existing older document records are preserved.

BEFORE INSTALLING — MAKE A BACKUP
--------------------------------
Open Terminal and run:

cd "$HOME/Desktop/kanishq-realty main" || exit
BACKUP="$HOME/Desktop/KanishQ-backup-before-pearl-layout-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP/admin/js" "$BACKUP/admin/css" "$BACKUP/js" "$BACKUP/css"
cp admin/js/admin.js "$BACKUP/admin/js/"
cp admin/css/admin.css "$BACKUP/admin/css/"
cp js/cms-project.js "$BACKUP/js/"
cp property.html "$BACKUP/"
cp css/pearl-providence.css "$BACKUP/css/"
echo "Backup saved at: $BACKUP"

INSTALL
-------
1. Download this ZIP.
2. Run the backup commands above first.
3. In Terminal, run:

unzip -o "$HOME/Downloads/KanishQ-Pearl-Layout-and-CMS-Update.zip" -d "$HOME/Desktop/kanishq-realty main"

4. Keep your Node server running.
5. In Chrome, open your local CMS, open the project, and press Command + Shift + R.
6. Use Preview first. Check the new project's sections and PDF gate before publishing.

NOTES
-----
- This ZIP contains only the five files listed above. It does not contain your project database, uploads, images, or original property listings.
- Do not delete the database or the existing media folders.
- Private PDFs remain in the server's private document storage and are delivered through the existing floor-plan lead/unlock flow.
- JavaScript syntax checks passed for the changed files and related server/front-end scripts.
- The automated npm test suite could not be completed in the temporary review copy because its Busboy dependency was not installed in that copy. Run npm install and npm test in your own project if you want to run the full suite locally.
