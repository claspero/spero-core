# spero-core

The code behind the [Claspero app](https://dapp.claspero.com). Claspero is an encrypted procurement protocol for robot training data on Solana. A buyer seals a brief, checks a random sample, and pays the operator directly in USDC. This package has no runtime dependencies. It runs in the browser and in Node 22 or later.

- **Sealed files:** X25519, HKDF-SHA256 and AES-256-GCM
- **Lock:** one memo on Solana with the hash of all files and keys
- **Sample:** the hash of a block that comes at least 32 slots after the lock
- **Receipt:** one text that the buyer wallet and the operator wallet sign (Ed25519)
- **Payment:** USDC from wallet to wallet, with a memo that names the batch

Claspero has no contract and never holds the money.

> No external team has audited this code. Use Solana devnet. Mainnet payments are in progress. A payment is final: an operator can take it and keep the keys, so start with a small batch. Wallets, amounts and times are public on Solana.

Related repositories: [spero-check](https://github.com/claspero/spero-check) finds bad recordings, [spero-verify](https://github.com/claspero/spero-verify) checks receipts, and [spero-spec](https://github.com/claspero/spero-spec) has the file formats.

## Library

```ts
import { draw, lock, lockFiles, newKeys, open, openEntry, readBatch, readCopy, refOf, sealOrder } from "spero-core";

// Buyer: seal one copy of the brief for each operator.
const buyer = await newKeys(), operator = await newKeys();
const { files } = await sealOrder(brief, "devnet", buyer.pub, [{ name: "A", key: operator.pub, part: "Sleeves" }]);

// Operator: open the brief, then encrypt the recordings.
const copy = readCopy(await open(operator, files[0].sealed));
const batch = await lockFiles(recordings, { copy: copy.copy, batch: 1, cluster: "devnet" });
// Send lockTx(wallet, await refOf(batch.manifest), blockhash, batch.root) with a Solana wallet.

// Both sides: read the first lock and draw the same sample.
const b = await readBatch(batch.file), l = await lock("devnet", await refOf(b.manifest));
if (l.state === "ready" && l.root === b.root) {
  const sample = await draw(l.draw.blockhash, b.root, b.manifest.files.length, copy.sampleSize);
  // Buyer: open a sample file with the key from the operator.
  const file = await openEntry(b.manifest.files[sample[0]], b.data(sample[0]), key);
}
```

## Tools

| Function | What it does |
|---|---|
| `missChance(files, bad, sample)` | The chance that a random sample misses every bad file. |
| `sampleFor(files, bad, chance)` | The smallest sample that keeps this chance at or below a limit. |
| `pickKeys(root, keys, positions)` | A key file with only the selected keys, for example the sample. |
| `openFiles(batch, keyFile)` | Opens each file that has a key, one at a time. |
| `batchError(manifest, brief)` | Compares a batch with the brief that it answers. |
| `amountDue(price, files)` | The USDC units for a number of files. |
| `finalTotal(payments)` | The sum of the payments that are final on Solana. |
| `signedBy(receipt)` | Shows which signatures are correct, and refuses one wallet for both sides. |
| `soldAs(receipt, file)` | Finds a recording that is in a receipt. |
| `copyOwner(order, text)` | Finds the operator that got a copy of the brief. |
| `payments(batch, wallet, root, max)` | Reads the USDC payments of a batch. The default limit is 10. |

## What it cannot do

- It cannot force a payment, a refund, or the release of a key.
- A block producer has a small influence on the block hash.
- An operator can lock a new batch number to get a different sample. Count the batch numbers.
- An operator can delete the copy number from copied text.

## Develop

```sh
npm ci
npm run typecheck
npm test
```

Report a security problem in private: open **Security** on GitHub, then **Report a vulnerability**.

## License

Apache-2.0
