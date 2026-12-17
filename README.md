# Pantry

Inventory, grocery list and weekly meals, stored in `data/pantry.json` in this repo (same setup as Tasks).

1. Push this folder to a new GitHub repo, then Settings → Pages → Deploy from branch `main`, folder `/`.
2. Give each household member access and their own fine-grained token (this repo only, Contents: read and write). Fine-grained tokens only reach repos owned by the token's owner or an org they belong to, so for a shared household repo put it in a free GitHub organization, add members there, and have each pick that org as the token's Resource owner.
3. On each phone open the Pages URL, tap ⚙, enter `owner/repo`, branch and their own token, then Safari → Share → Add to Home Screen.

Works offline: edits are kept on the device and merged into GitHub when back online (newest `updated` per item wins; deletes are tombstones).
Tests: `node tests/lib.test.mjs`
