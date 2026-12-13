# Bidora repository instructions

Write public documentation for users and contributors. Keep internal planning notes outside version control.

Maintain the user-facing guide alongside changes to Bidora. The guide source is `docs/user-guide/guide.html`. Publish both the printable PDF and the editable DOCX from that source.

For a feature addition, removal or change that affects a user workflow, update the relevant guide steps, button labels, examples, expected results and troubleshooting in the same change. Refresh affected screenshots in `docs/user-guide/images/` with fictional test data. Identify an example as local demo, Cardano Preprod or local Midnight verification where that distinction matters. Use proof and award claims supported by the test or transaction.

After editing the guide, run `node scripts/export-user-guide.mjs` and `python scripts/export-user-guide-docx.py`. Review the exported pages in both formats and refresh the shareable bundle. If editing the Word edition directly, apply the content changes to the guide source before exporting again. Update the contents and page numbers when adding or removing a section. Internal changes that leave the documented behavior and setup unchanged need no guide edit.

Keep the guide separate from implementation notes in the root README. See `docs/user-guide/README.md` for the guide assets and export steps.


Maintain the separate technical guide in docs/technical-guide/guide.html alongside changes to tools, setup, wallets, networks, development commands and troubleshooting. Include working platform links and illustrated examples. Export its PDF and editable DOCX with --technical passed to both exporters, review both files and refresh the technical guide bundle.
