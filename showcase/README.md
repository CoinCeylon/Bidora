# BidoraZK public showcase

The public showcase presents fictional screenshots, a captioned walkthrough, public testnet evidence and both guidebooks. It is a static site for visitors and reviewers.

From the repository root, run `node scripts/build-showcase.mjs`. This creates the Vercel upload folder at `output/bidorazk` from explicit public assets. To preview it, run `python -m http.server 5178 --bind 127.0.0.1 --directory output/bidorazk` and open [the preview](http://127.0.0.1:5178/).

In a signed-in Vercel CLI session, run `npx vercel deploy output/bidorazk --prod` and select or create the `bidorazk` project. Verify the project URL and guide downloads after deployment. Rebuild the upload folder after refreshing the guide editions or walkthrough assets.
