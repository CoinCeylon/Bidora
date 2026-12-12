# Bidora

**Private bids. Verifiable procurement.** UniHack 2026 · Apache 2.0

Bidora is a local procurement prototype for buyer teams comparing business quotations. Email attachments can expose prices early and make it hard to prove which version a supplier sent. Bidora gives each request for quotation (RFQ) a deadline, seals quotations in the browser and lets an auditor compare the exact PDF bytes with a recorded SHA-256 commitment.

[Watch the captioned demo](./Bidora-demo.mp4)

[Read the illustrated user guide](./docs/user-guide/Bidora-User-Guide.pdf) or open the [browser edition and sample files](./docs/user-guide/README.md).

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
| Midnight | Compact eligibility circuit, Docker prover and native verification on an isolated local ledger |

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

The published Bidora demo uses real Midnight proofs verified on a local ledger. The public deployment and its verification call are still pending. Use a dedicated testnet wallet and fictional supplier inputs.

1. In Lace, select **Midnight Preprod** and copy the Midnight account's unshielded receive address. Request tNIGHT and register it for DUST generation. Wait for spendable DUST before deploying. Cardano Preprod tADA is used for the separate Cardano transactions in Bidora. [Midnight wallet funding](https://docs.midnight.network/guides/acquire-tokens).
2. Use the version-matched **deploy and call** example to set up the Midnight Preprod providers. Create a Blockfrost project for **Midnight Preprod** if using its indexer. Keep that key in the deployment environment, separate from Bidora's optional Cardano Blockfrost key. Pair Compact 0.37.0 and proof server 9.0.2 with Midnight.js 6.0.0 as shown in the [Midnight compatibility matrix](https://docs.midnight.network/relnotes/support-matrix) and the [browser deployment guide](https://docs.midnight.network/guides/browser-dapp).
3. In that deployment project, use Bidora's compiled `contracts/bidora.compact` and provide the three witness callbacks shown in `scripts/prove.mjs`. Deploy with the SDK's `deployContract`, approve the testnet fee in the deployment wallet, and save the contract address and deployment transaction ID. Bidora's existing runner requires a deployed contract and provider configuration. Update and test that runner against the deployment SDK before switching the supplier portal to public mode.
4. Call `verifySupplierEligibility` on the deployed contract with fictional inputs and the RFQ commitment. Wait for finalization and confirm that the public supplier counter increases and the commitment is visible. Keep the explorer links for both the deployment and the verification call. [Deploying and operating a contract](https://docs.midnight.network/guides/deploy-and-operate#promoting-a-deployment-to-preprod).
5. After the public call works, configure the deployed-contract runner's local `midnight-providers.mjs` and set `MIDNIGHT_CONTRACT_ADDRESS` in the server environment. Restart Bidora and repeat the supplier flow. Until then, leave the address empty to use the verified local demo.

## QA

Run `npm test` after building. The Playwright script uses installed Chrome, a temporary SQLite database, an isolated loopback port and an unavailable proof endpoint. It exercises creation, rejection below threshold, browser encryption, masking, opening, integrity checks, restoration, blocked awards and successful award history. Screenshots go to test-results. This is a local integration test. No transaction is signed. The video is a silent captioned walkthrough assembled from those screens.

## Product adoption

Start with procurement teams at Sri Lankan SMEs and universities that already request several PDF quotes for each purchase. A pilot can run alongside a familiar purchasing process. Buyers publish one low-risk RFQ, invite existing vendors and compare the resulting audit history with their normal email archive. Suppliers keep their current PDF format. Measure time to compare, supplier completion rate, disputes per RFQ and repeat buyer use.

The proposed revenue model combines a buyer subscription based on team size and monthly RFQs with optional supplier verification passports. Basic bidding stays free. A passport would let a supplier reuse issuer-backed eligibility credentials across participating buyers, with consent, expiry and revocation checks. Charge for verification and renewal only after an issuer partnership is in place. Track cost per verified bid including proof infrastructure, chain fees, support and retention. Compare that cost against subscription revenue during the pilot before committing to pricing.

**Deployment limits.** This is a single-workspace hackathon demo. Role switching has no authentication. Anyone with access can create requests, use demo controls, read opened bids or award. Keep it on loopback with fictional data. Before a real pilot add authenticated organization membership, buyer authorization, signed wallet ownership, isolated storage and managed key custody, credential issuance, abuse limits, malware scanning, independent audit retention and transaction reconciliation. Disabling demo controls alone does not provide these protections.



