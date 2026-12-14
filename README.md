# Bidora

**Private bids. Verifiable procurement.** UniHack 2026 · Apache 2.0

Bidora is a local procurement prototype for buyer teams comparing business quotations. Email attachments can expose prices early and make it hard to prove which version a supplier sent. Bidora gives each request for quotation (RFQ) a deadline, seals quotations in the browser and lets an auditor compare the exact PDF bytes with a recorded SHA-256 commitment.

[Watch the captioned demo](./Bidora-demo.mp4)

[Try BidoraWeb](https://bidoraweb.vercel.app/) to open the full Bidora app. Choose **Quick demo** to explore sample RFQs, seal a fictional quotation, and review the audit trail without a wallet. Use fictional data in the shared online workspace.

[Read the illustrated user guide](./docs/user-guide/Bidora-User-Guide.pdf) or open the [browser edition and sample files](./docs/user-guide/README.md).

[Technical guide and platform setup](./docs/technical-guide/README.md)

[Visit the BidoraZK public showcase](https://bidorazk.vercel.app/) or read the [showcase publishing steps](./showcase/README.md).

## Run locally

Use Node.js 24, npm and a current Chrome installation. Run from the repository root.

```sh
npm ci
npm run setup
npm run build
npm start -- -H 127.0.0.1
```

Open http://127.0.0.1:3000. For development use `npm run dev -- -H 127.0.0.1` instead of build and start. Use localhost or HTTPS for Web Crypto. Stop the server before regenerating Prisma on Windows.

Setup creates a local .env from .env.example, generates a random HMAC secret and a 3072-bit RSA private key in bidora.pem, prepares SQLite and adds five RFQs and 17 quotations to an empty demo database. Keep the private key with the database backups. Losing it makes existing bids unreadable. If you prepare .env manually, set ENCRYPTION_SECRET to at least 32 random bytes encoded as hex. Never commit local secrets. The demo requires no wallet or external services when the proof server is offline.

## Try the workflow

1. Select **Create RFQ**. Enter a title, requirements, budget, future deadline and minimum score. You can also open a sample RFQ.
2. Switch to **Supplier**. Use a fictional tax ID, score of 90 and active registration. A score below the RFQ minimum fails. If the local proof server is unreachable, demo mode produces a clearly marked demo proof. Enter a company, whole LKR amount and a test PDF up to 3 MB. Submit before closing.
3. Open **Buyer**. Confirm the bid is sealed. Use **Fast-Forward Deadline (Demo)** for a local RFQ. Compare prices and download PDFs. The database clock check also applies to direct API requests using the server time.
4. Open **Audit explorer**, choose the RFQ and quotation and verify the stored file. Optionally select a local PDF for comparison. Simulate tampering without an uploaded file, then verify again. Repeating the simulation toggles the same byte back. Altered quotations cannot win.
5. Award an authentic bid in Buyer and review the award event in Audit explorer. Only one award is allowed.

## Architecture and trust boundaries

| Layer | Responsibility |
| --- | --- |
| Next.js App Router, React, Tailwind and Lucide | Overview, role navigation, supplier form, bid comparison and public audit explorer |
| Browser Web Crypto | Hash PDF bytes, encrypt the amount and PDF together using a fresh AES-256-GCM key and 96-bit IV, wrap the key using RSA-OAEP SHA-256 |
| Next.js route handlers and Prisma 6 | Validate documents, consume short-lived eligibility receipts, enforce deadlines and atomically record awards and events |
| SQLite | Store encrypted envelopes, wrapped keys, RFQs, supplier names and wallet identifiers, credential commitments and event history |
| Cardano Preprod | Optional public commitments under metadata label 2026, retrieved through Koios or Blockfrost |
| Midnight | Compact eligibility circuit and Docker prover, with local ledger verification or an operator-funded Preprod call |

Bid.quotedAmountLKR stays null in SQLite. The API decrypts on submission to validate the PDF and commitment, on verification to recompute the hash, and after closing to reveal prices. Before closing, GET /api/bids returns SEALED_UNTIL_DEADLINE for both protected fields and omits the PDF and wrapped key. The lock is enforced by application code. The server holds the decryption key and is trusted. The tamper demo changes one plaintext byte and re-encrypts with a fresh IV so the verifier can display both digests. An unauthorized ciphertext edit would instead fail GCM authentication.

Only RFQ identifiers, event names, timestamps, document hashes and proof commitments go into Cardano metadata. Creation hashes the normalized RFQ fields. Awards reference the winning document hash within its RFQ. Prices, PDF contents, tax IDs and supplier names stay off-chain. A PDF digest proves byte equality only. It does not validate the document's claims or bind the separately entered price to the PDF.

## Cardano Preprod setup

The default provider is public Koios Preprod. No account or API key is needed. To use Blockfrost instead, create a Cardano Preprod project at https://blockfrost.io, set BLOCKFROST_PROJECT_ID in the local .env and restart the server. Keep it server-side. Do not use a NEXT_PUBLIC variable for this credential. The Blockfrost path is optional and needs a valid key to test.

1. In Lace or Eternl, select Cardano Preprod. Reload Bidora and connect. Click the connected wallet button to open setup.
2. Copy the testnet address. Open https://docs.cardano.org/cardano-testnet/tools/faucet/ and select Pre-production and Receive test ada. Paste the address and request test funds if needed.
3. Choose **Check Preprod funds**. A testnet ID alone cannot distinguish Preview and Preprod. The server checks public transaction output references against the configured Preprod indexer and fetches current fee parameters. The app checks up to 20 ADA-only outputs and requires at least 2 tADA in matched inputs. The optional Blockfrost path checks the largest output only.
4. Choose **Prepare test RFQ**, review the fictional request and click **Review in wallet**. Check the metadata and fee in the wallet. All change should return to your own testnet address. Signing requires your approval. Never enter seed words or wallet passwords in Bidora.
5. Keep the app open while it polls for confirmation. The server checks the app, event, RFQ ID, hash, proof commitment and timestamp format at label 2026. Once published, open the Preprod link in Buyer or Audit explorer. If confirmation times out, check the transaction hash before retrying to avoid duplicate fees.

Connected wallets use Preprod for creation, bidding and awards. An unavailable provider or failed signature stops that action. Disconnect for a local demo. Local records share the same database as the documents and provide no independent immutability. DEMO_MODE=false requires Cardano commitments and live Midnight proofs. Use a fresh database when switching modes.

## Midnight eligibility proofs

On Windows with Docker Desktop running, run from the repository root:

```powershell
pwsh -File scripts/setup-midnight.ps1
node scripts/test-midnight.mjs
```

Setup checks the Compact 0.37.0 compiler archive, generates the circuit artifacts, starts the [Ledger 9 proof server](https://docs.midnight.network/getting-started/installation) on loopback and builds a native Midnight Ledger verifier with cryptographic verification enabled.

Open the Supplier portal, use fictional credentials and choose **Generate Midnight proof**. For the sample RFQ with minimum 80, use a score of 95 and check active business registration. Bidora executes the compiled circuit, requests a real proof from Docker, and checks the proved transaction against the circuit's verifier key on an isolated local Midnight ledger. The receipt stores a SHA-256 digest of the proof. A Cardano bid transaction can commit that digest. Proving uses self-reported test inputs. The application server processes those inputs and uses an HMAC of the tax ID as the witness.

For local verification leave MIDNIGHT_CONTRACT_ADDRESS empty. Demo mode uses a labeled simulation when the proof server is unreachable. Errors from a reachable server or verifier stop the eligibility check. Existing demo receipts and signed bids retain the proof provenance they had when recorded.

### Deploy to Midnight Preprod

Bidora’s contract was deployed to public Midnight Preprod on 13 December 2026. The standalone `verifySupplierEligibility` sample succeeded and raised the public supplier count from 0 to 1. By default the Supplier portal uses the local verifier. To route the portal to the deployed contract, follow the operator wallet and environment setup in the [technical guide](./docs/technical-guide/guide.html#operator).

| Record | Address or transaction hash | Block |
| --- | --- | --- |
| Contract | `ac962c6044dd84e2c1ffbfad966e729094e1419f91b07b686ad0b620e704fa5e` | |
| Deployment | `afaa0e41225f158ce6400973e6999dc61fa7e6d1df1bf09797b76f8627bcde1f` | 3825963 |
| Sample eligibility call | `87c68f2ddcb0a01d0c8f448d26af7aa5cd1f24399e360f6841afb0c75576032c` | 3825975 |
| First Supplier portal eligibility call | `e9387ba1bded91955b5675dbedb8939e7ecade50d264390ef8dce51b6505c` | 3826976 |
| Supplier portal example shown in the guides | `47813c22cdf073a8c1e2005f83fd78c1135184f525fecb6c6ea03f47d8b43edb` | 3827032 |

Search by contract address or transaction hash in the [Midnight Preprod Explorer](https://preprod.midnightexplorer.com/). The deployment tool displays Midnight transaction identifiers.

The Supplier portal’s test call raised the verified supplier count from 1 to 2. Bidora issued the receipt after confirmation, then accepted it with a sealed fictional quotation.

After running the Midnight proof setup above, run these commands from the repository root.

```sh
npm --prefix tools/midnight-preprod ci
npm --prefix tools/midnight-preprod run build
npm --prefix tools/midnight-preprod start
```

1. Open the [local deployment page](http://127.0.0.1:5176/) in your Lace browser. Select **Midnight Preprod** in Lace, request tNIGHT for its unshielded address, and register it to generate DUST. If Lace needs a proving endpoint, point it at `http://localhost:6300`. [Midnight wallet funding](https://docs.midnight.network/guides/acquire-tokens).
2. Click **Connect Midnight Lace**. Enter a Blockfrost project ID for **Midnight Preprod** and create a separate password for this browser’s private state store. The page keeps the project ID in the form for this session. [Midnight browser deployment](https://docs.midnight.network/guides/browser-dapp).
3. When Lace has spendable DUST, click **Deploy with Lace** and review the request in Lace. Keep the page open until it displays the confirmed contract address and transaction ID. Use the same browser profile and private state password to reopen the contract later.
4. Click **Read public state** to record the starting supplier count. Click **Run sample verification** and approve the testnet transaction in Lace. After confirmation, read the public state again. The count should increase by one and the latest commitment should change.

## QA

Run `npm test` after building. The Playwright script uses installed Chrome, a temporary SQLite database, an isolated loopback port and an unavailable proof endpoint. It exercises creation, rejection below threshold, browser encryption, masking, opening, integrity checks, restoration, blocked awards and successful award history. Screenshots go to test-results. This is a local integration test. No transaction is signed. The video is a silent captioned walkthrough assembled from those screens.

Use `node scripts/test.mjs --local-proofs` with the local verifier, `node scripts/test.mjs --preprod-unavailable` to check fail-closed behavior, or `node --env-file=.env scripts/test.mjs --preprod-proofs` with a funded operator wallet for a live Midnight call and local sealed bid.

## Product adoption

Start with procurement teams at Sri Lankan SMEs and universities that already request several PDF quotes for each purchase. A pilot can run alongside a familiar purchasing process. Buyers publish one low-risk RFQ, invite existing vendors and compare the resulting audit history with their normal email archive. Suppliers keep their current PDF format. Measure time to compare, supplier completion rate, disputes per RFQ and repeat buyer use.

The proposed revenue model combines a buyer subscription based on team size and monthly RFQs with optional supplier verification passports. Basic bidding stays free. A passport would let a supplier reuse issuer-backed eligibility credentials across participating buyers, with consent, expiry and revocation checks. Charge for verification and renewal only after an issuer partnership is in place. Track cost per verified bid including proof infrastructure, chain fees, support and retention. Compare that cost against subscription revenue during the pilot before committing to pricing.

**Deployment limits.** This is a single-workspace hackathon demo. Role switching has no authentication. Anyone with access can create requests, use demo controls, read opened bids or award. Keep it on loopback with fictional data. Before a real pilot add authenticated organization membership, buyer authorization, signed wallet ownership, isolated storage and managed key custody, credential issuance, abuse limits, malware scanning, independent audit retention and transaction reconciliation. Disabling demo controls alone does not provide these protections.



