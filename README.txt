RANGERS ARCANI WIKI — WIKI EXPERIENCE v2.0
=========================================
Install after Adventurer's Path v1.0, Item Acquisition v1.0 and Character Workspace v1.7.
All files in this archive go in the ROOT of the GitHub Pages repository.
Do not upload README.txt unless desired.

1. Back up your currently working HTML files (or keep the current Git commit).
2. Add wiki-experience.css; replace global-search.js and guides.js.
3. Replace the included 12 HTML files (only if you have not made more recent local edits).
   Their original page content and feature scripts are kept; the only HTML changes are shared stylesheet/script includes (and a cache version for guides.js).
   The shared JS replaces the navigation inside the existing header at runtime, not the page content.
4. quests.html was not available in the current local source set. Open YOUR existing quests.html on GitHub, click Edit, and insert these two lines before </head>:

<link rel="stylesheet" href="wiki-experience.css?v=2.0" data-ra-experience>
<script defer src="global-search.js?v=2.0"></script>

   If a global-search.js script already exists on the page, replace that script tag rather than adding a second one.
   Use the same two lines on any newer/customized public HTML page, instead of replacing that page from the ZIP.
   Do not add them to admin/login/editor pages unless you specifically want public navigation there.
5. Commit, then reload (Ctrl+F5). No SQL, no new tables, no changes to supabase.js, planner-assets, minimap or existing game data.

WHAT'S NEW
- Same Home / Guides / Encyclopedia / Tools / Wiki navigation across supported pages; mobile compact menu; map header uses compact mode even on desktop.
- Ctrl+K or Search opens a grouped search dialog. Search items, monsters, quests, EXP spots, treasure rewards, published guides, skills/talents, NPC names and coordinates.
- Database sources use status=published, including when administrator is signed in. Pages of 250 records fetched only when search is first opened. An unavailable source is reported without blocking other sources; Retry retries only failed sources.
- Search result Preview gives a short fact card, deep links, and actual atlas artwork for items/monsters when available. Item source links preserve quality; Build Preview uses normal quality unless a quality is specified and chooses the default eligible slot; Planner still requires explicit confirmation to equip. Not every item exists in the Planner.
- Hover/focus on actual entity links shows a small preview with links; ordinary touch links open a preview first. Existing custom click handlers retain precedence. Close/Esc dismisses. Text without a real entity link is not automatically modified.
- Links to spell/talent results open the relevant class library and expand the matching spell/talent. NPCs show recorded coordinates and can open World Map; map auto-centering on NPCs is NOT implemented. Chest map links use the existing chest deep link.
- Item related monster previews use recorded imported loot, including pools. For full, current acquisition data, use Item Codex / Where to get it. No guessed drop probabilities.
- Static spell/treasure/NPC data use the already installed game assets; database contents are fetched anew on a new page session. No hidden or unpublished quest records indexed. No external API or new data upload.
- Shared CSS is scoped to the new navigation, dialogs, previews and breadcrumbs; specialized page layouts and calculator logic are unchanged.

CHECK AFTER INSTALL
Open frontpage, Items, Bestiary, Planner, World Map and Adventurer's Path. Try Ctrl+K -> Bone Spear -> Preview -> Where to get it / Build preview. Try Runic Invocation -> open spell. Try an NPC name. Try hover or tap on an existing item link in a quest/monster card. Check mobile Menu and Esc/close. If the old version appears, reload without cache.

LIMITATIONS
The live GitHub Pages site and Supabase project were not accessed or tested. Tests are isolated with retained HTML/CSS and mocked database responses. Existing feature modules are not replaced except guides.js (deep links). The archive uses the latest retained HTML versions, not a fresh download of your live repo; use the two-line manual installation if your files have changed. The missing quests.html is intentionally not replaced. No new Adventure Journal or Quality Manager in this release.
