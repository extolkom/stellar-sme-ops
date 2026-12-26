use soroban_sdk::Env;

use crate::types::{DataKey, Escrow, EscrowError};

// Approximate ledger TTL values (5 seconds per ledger):
// Threshold: ~1 day (17,280 ledgers), Bump: ~30 days (518,400 ledgers)
const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280;
const INSTANCE_BUMP_AMOUNT: u32 = 518_400;

const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 518_400;

pub fn extend_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_LIFETIME_THRESHOLD, INSTANCE_BUMP_AMOUNT);
}

pub fn next_escrow_id(env: &Env) -> Result<u64, EscrowError> {
    let current: u64 = env
        .storage()
        .instance()
        .get(&DataKey::EscrowCounter)
        .unwrap_or(0);
    let next = current
        .checked_add(1)
        .ok_or(EscrowError::ArithmeticOverflow)?;
    env.storage().instance().set(&DataKey::EscrowCounter, &next);
    extend_instance(env);
    Ok(next)
}

pub fn get_escrow_counter(env: &Env) -> u64 {
    env.storage()
        .instance()
        .get(&DataKey::EscrowCounter)
        .unwrap_or(0)
}

pub fn save_escrow(env: &Env, escrow: &Escrow) {
    let key = DataKey::Escrow(escrow.id);
    env.storage().persistent().set(&key, escrow);
    env.storage().persistent().extend_ttl(
        &key,
        PERSISTENT_LIFETIME_THRESHOLD,
        PERSISTENT_BUMP_AMOUNT,
    );
    extend_instance(env);
}

pub fn load_escrow(env: &Env, escrow_id: u64) -> Result<Escrow, EscrowError> {
    let key = DataKey::Escrow(escrow_id);
    let escrow: Escrow = env
        .storage()
        .persistent()
        .get(&key)
        .ok_or(EscrowError::EscrowNotFound)?;
    env.storage().persistent().extend_ttl(
        &key,
        PERSISTENT_LIFETIME_THRESHOLD,
        PERSISTENT_BUMP_AMOUNT,
    );
    extend_instance(env);
    Ok(escrow)
}
