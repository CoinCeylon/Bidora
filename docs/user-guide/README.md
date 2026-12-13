# Bidora User Guide

- [Printable PDF](./Bidora-User-Guide.pdf)
- [Editable Word edition](./Bidora-User-Guide.docx)
- [Browser edition and editable source](./guide.html)
- [Blue Harbour quotation](./examples/Bidora-midnight-quotation.pdf)
- [Original integrity sample](./examples/Bidora-test-quote.pdf)
- [Altered integrity sample](./examples/Bidora-tamper-test.pdf)

Open the browser edition as a local file. Keep the `images` and `examples` folders next to `guide.html`. The guide links to the local server at port 3000 and to the invite-only BidoraWeb workspace.

When a feature changes, edit the guide source, update affected figures and review the printed pages. Run `node scripts/export-user-guide.mjs` from the repo root after installing the app dependencies and Chrome. You can set `BIDORA_GUIDE_BROWSER=msedge` to use Edge. Chromium generates the PDF from the same source shown in the browser edition.

Run `python scripts/export-user-guide-docx.py` to generate an editable Word edition from the same source. It requires `python-docx`, `lxml` and Pillow. Both exports embed the screenshots. If someone edits the Word edition directly, apply the same changes to the HTML source before regenerating the exports.

The guide uses cropped walkthrough screenshots with fictional data. The recorded Preprod RFQs, bids and award link to their confirmed transactions.

After exporting both guides, run `python scripts/export-guide-bundles.py` to refresh the shareable bundles.
