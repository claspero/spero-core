# Changelog

## v0.11.0

- `payments` has a limit that you can raise. The default is 10.

## v0.10.0

- `copyOwner`: find the operator that got a copy of the brief from its copy number.

## v0.9.0

- `soldAs`: find an exact copy of a sold recording.

## v0.8.0

- `signedBy`: check both signatures of a receipt. One wallet cannot sign for both sides.

## v0.7.0

- `amountDue` and `finalTotal`: compare the price of a batch with its final payments.

## v0.6.0

- `batchError`: compare the order copy, the network and the number of files with the brief.

## v0.5.0

- `openFiles`: open each file that has a key, one at a time.

## v0.4.0

- `pickKeys`: a key file with only the selected keys. It cannot include another key by mistake.

## v0.3.0

- `sampleFor`: the smallest sample that keeps the chance of a miss at or below a limit.

## v0.2.0

- `missChance`: the chance that a random sample misses every bad file.

## v0.1.0

- Sealed briefs: one numbered copy for each operator.
- Batch files: each recording has its own key, and one hash covers all files and keys.
- Lock on Solana with the Memo program. The first valid lock counts.
- Random sample from a block that comes after the lock.
- Receipts that two wallets sign.
- Direct USDC payments on devnet that name one batch.
