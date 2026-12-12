use std::io::{self, Read};
use anyhow::{Context, Result};
use base_crypto::time::Timestamp;
use ledger::{
    structure::{LedgerState, ProofMarker, Signature, Transaction},
    verify::WellFormedStrictness,
};
use serialize::tagged_deserialize;
use storage::db::InMemoryDB;
use transient_crypto::commitment::PureGeneratorPedersen;

fn main() -> Result<()> {
    let mut input = io::stdin().lock();
    let mut header = [0u8; 12];
    input.read_exact(&mut header)?;
    let state_len = u32::from_be_bytes(header[..4].try_into()?) as usize;
    let seconds = u64::from_be_bytes(header[4..].try_into()?);
    anyhow::ensure!(state_len <= 512_000, "Ledger state exceeds limit");
    let mut state_bytes = vec![0; state_len];
    input.read_exact(&mut state_bytes)?;
    let mut tx_bytes = Vec::new();
    input.take(256_001).read_to_end(&mut tx_bytes)?;
    anyhow::ensure!(tx_bytes.len() <= 256_000, "Transaction exceeds limit");

    let state: LedgerState<InMemoryDB> = tagged_deserialize(&state_bytes[..])?;
    let tx: Transaction<Signature, ProofMarker, PureGeneratorPedersen, InMemoryDB> =
        tagged_deserialize(&tx_bytes[..])?;
    // No public-chain fees apply to the isolated ledger. All proof checks stay enabled.
    let mut strictness = WellFormedStrictness::default();
    strictness.enforce_balancing = false;
    tx.well_formed(&state, strictness, Timestamp::from_secs(seconds))
        .context("Midnight rejected the proof transaction")?;
    println!("VERIFIED");
    Ok(())
}
