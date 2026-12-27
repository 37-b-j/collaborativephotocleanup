# Changelog

## v1.2.1

- **Desktop layout** (from 769 px): the cleanup page uses the full width (up to 1800 px), no footer there. The header shows the folder button (shortened path, full path as tooltip) and the six pages in one row; the separate folder row is gone.
- **Side panel** (from 900 px): the big photo fills the height on the left (preview 2048 px); a 340 px column on the right shows the reason, all thumbnails by rank as a scrollable 3-column grid with frame and a separate star button, a short key hint and the buttons. "Raster" still opens the large grid.
- **Keyboard**: arrows = previous/next photo, Space or S = star, Enter = main button (confirmation still applies), F = full screen viewer, Esc = close the viewer or grid, Z = undo. Ignored while a text field has focus; a focused button is not triggered twice.
- **Zoom viewer**: full screen viewer with zoom up to 8x (wheel, double click, pinch, buttons); zoom and section stay when switching photos.
- **Fix**: grid cells no longer overlap from the second row on; each cell has its own zoom button.

## v1.2.0

- **Series by series**: The cleanup view opens with the series screen. Each series shows the photos by rank with a star proposal (star = keep, no star = marked for deletion); one tap accepts the series. A series appears as soon as its photos are rated.
- **Single photos**: After the series, photos without series follow with Delete, Later and Keep (swipe right keeps, left deletes). Skipped series and photos are offered again at the end.
- **Undo**: For 6 seconds after each step, "Rückgängig" restores the previous votes on the server and locally.
- **Server votes win**: On load the votes from `GET /api/v1/my-votes` replace local ones; local skips stay.
- **Ranking**: Near-identical photos with fluctuating face counts are treated as equal (`phash` per image in the cluster API).
- **Mobile**: Compact one-row header, app height uses `100dvh`, small bottom padding with safe area.
- **Removed**: Sections overview ("Gut", "Schlecht"), card stack, cluster overview and bulk buttons.
- **Fix**: The request token is read from `OC.requestToken` (fallback `data-requesttoken` on `<head>`), so removing votes no longer fails with 412.
- **Fix**: "Neustart (gleicher Ordner)" asks for confirmation and removes only the votes of the selected folder's photos (at most 5 requests at a time); votes of other folders stay. The final statistics count only this folder. Stale responses after a folder change are ignored, and undo is cleared when a new flow starts.

## v1.1.0

- **Rating in the browser**: Photos of a series are rated by sharpness, number of faces, open eyes and smile (MediaPipe Face Landmarker, only at the face positions found by Recognize). Photos stay on the device and in Nextcloud; results are cached in IndexedDB.
- **Sections**: After loading, the start view offers "Gut" (best photos of each series), "Schlecht" (the rest, with the favorite and a reason) and "Einzelfotos" (photos without series). Series can still be walked through one by one.
- **Bulk buttons**: "Alle zum Löschen vormerken" / "Alle behalten" with confirmation, in packages of 200.
- **Settings**: Eye-closed limit and sharpness tolerance, button to recalculate the ratings.
- **API**: Face positions (`faceBoxes`) per image, model route `GET /api/v1/face-model`.
- **Fix**: "Restart (same folder)" now really deletes votes on the server (route `DELETE /api/v1/vote/delete`).
- **Fix**: Typos in the cleanup view.

## v1.0.33

- **Swipe while scrolling**: A cancelled pointer (vertical scrolling) no longer votes, opens or skips. Vertical gestures do nothing; skipping only via the button.
- **Several favorites**: The API returns `favorites` per cluster. If the top photo has at least one face, all photos with the same face count are favorites; otherwise only the largest. "Keep favorites" keeps all of them.
- **Everything at a glance**: On phones image and buttons fit on the screen without scrolling; the footer is hidden.
- **Standalone PWA**: The app ships its own `img/manifest.json` (`display: standalone`), so the installed app opens without address bar.
- **Scan only user photos**: The background job only hashes images under `files/` and group folders (no thumbnails, appdata, trash or versions), uses the query builder and resolves mimetype IDs at runtime.
- **Tests**: Unit tests for tied favorites and the scan query.
- **Faces from Recognize**: The cluster favorite is now the photo with the most faces detected by the Recognize app (per user), ties go to the largest file. The EXIF-based face count (always 0) was removed.
- **Without Recognize**: Clustering keeps working, face counts are 0.
- **Tests**: Added PHPUnit setup (`composer install && composer test`).

## v1.0.14

- **Forced delete**: Removed consensus guard from cleanup execute — admin can force-delete without full team consensus
- **Z-index fixes**: Overlays now render above Nextcloud header and app's internal navigation bar
- **±5 threshold steps**: Cluster sensitivity slider now increments in steps of 5 for better usability
- **"Alle behalten" button**: Added "Keep all" button in cluster overview for batch-keeping entire clusters
- **"Forciert löschen" button**: Execute button text updated to reflect forced deletion mode
- **New app icon**: AI-generated modern app icon (192px + 512px)
- **"Exclusively vibe coded"**: Added to app footer, README, and app description
- **Code cleanup**: Removed all .bak backup files from repository

## v1.0.10

- Initial release with cluster-based photo review
- Perceptual hash (pHash) duplicate detection (16x16 average hash)
- Swipe gestures for mobile photo voting
- Quarantine folder system for safe deletion
- PWA support with service worker caching
- Configurable Hamming distance threshold (0-100)
