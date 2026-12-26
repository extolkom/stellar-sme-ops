#![no_std]

mod storage;
mod types;

#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contractimpl, symbol_short, token, Address, BytesN, Env, String, Vec,
};

use crate::storage::{extend_instance, get_escrow_counter, load_escrow, next_escrow_id, save_escrow};
use crate::types::{Escrow, EscrowError, EscrowStatus, Milestone, MilestoneStatus};

const MAX_MILESTONES: u32 = 25;
const MAX_EVIDENCE_URI_LEN: u32 = 128;

#[contract]
pub struct MilestoneEscrowContract;

#[contractimpl]
impl MilestoneEscrowContract {
    /// Returns the contract version identifier.
    pub fn version(_env: Env) -> u32 {
        1
    }

    /// Returns total number of escrows created.
    pub fn escrow_count(env: Env) -> u64 {
        extend_instance(&env);
        get_escrow_counter(&env)
    }

    /// Creates a new multi-milestone escrow agreement in `Created` status.
    /// Does not move tokens until `fund_escrow` is called by the buyer.
    pub fn create_escrow(
        env: Env,
        buyer: Address,
        vendor: Address,
        arbiter: Option<Address>,
        token: Address,
        milestone_amounts: Vec<i128>,
        milestone_due_ts: Vec<u64>,
    ) -> Result<u64, EscrowError> {
        buyer.require_auth();

        if buyer == vendor {
            return Err(EscrowError::InvalidParties);
        }

        if let Some(ref arbiter_addr) = arbiter {
            if *arbiter_addr == buyer || *arbiter_addr == vendor {
                return Err(EscrowError::InvalidParties);
            }
        }

        let count = milestone_amounts.len();
        if count == 0 || count > MAX_MILESTONES || count != milestone_due_ts.len() {
            return Err(EscrowError::InvalidMilestones);
        }

        let mut total_amount: i128 = 0;
        let mut milestones: Vec<Milestone> = Vec::new(&env);

        for i in 0..count {
            let amount = milestone_amounts
                .get(i)
                .ok_or(EscrowError::InvalidMilestones)?;
            if amount <= 0 {
                return Err(EscrowError::InvalidAmount);
            }
            let due_ts = milestone_due_ts
                .get(i)
                .ok_or(EscrowError::InvalidMilestones)?;

            total_amount = total_amount
                .checked_add(amount)
                .ok_or(EscrowError::ArithmeticOverflow)?;

            milestones.push_back(Milestone {
                amount,
                due_ts,
                status: MilestoneStatus::Pending,
                evidence_hash: None,
                evidence_uri: None,
                rejection_count: 0,
                disputed_by: None,
                settled_at: None,
            });
        }

        let id = next_escrow_id(&env)?;
        let escrow = Escrow {
            id,
            buyer: buyer.clone(),
            vendor: vendor.clone(),
            arbiter,
            token: token.clone(),
            total_amount,
            released_amount: 0,
            refunded_amount: 0,
            funded: false,
            status: EscrowStatus::Created,
            created_at: env.ledger().timestamp(),
            milestones,
        };

        save_escrow(&env, &escrow);

        env.events().publish(
            (symbol_short!("esc_new"), id),
            (buyer, vendor, token, total_amount, count),
        );

        Ok(id)
    }

    /// Transfers `total_amount` from the buyer into contract custody.
    /// Prevents duplicate funding.
    pub fn fund_escrow(env: Env, escrow_id: u64) -> Result<(), EscrowError> {
        let mut escrow = load_escrow(&env, escrow_id)?;
        escrow.buyer.require_auth();

        if escrow.funded {
            return Err(EscrowError::AlreadyFunded);
        }
        if escrow.status != EscrowStatus::Created {
            return Err(EscrowError::InvalidStatus);
        }

        let token_client = token::Client::new(&env, &escrow.token);
        let buyer_balance = token_client.balance(&escrow.buyer);
        if buyer_balance < escrow.total_amount {
            return Err(EscrowError::InsufficientBalance);
        }

        // Update state prior to external token transfer (checks-effects-interactions).
        escrow.funded = true;
        escrow.status = EscrowStatus::Funded;
        save_escrow(&env, &escrow);

        token_client.transfer(&escrow.buyer, &env.current_contract_address(), &escrow.total_amount);

        env.events().publish(
            (symbol_short!("esc_fund"), escrow_id),
            (escrow.buyer, escrow.total_amount),
        );

        Ok(())
    }

    /// Vendor submits a pending milestone with a SHA-256 evidence hash and optional short URI reference.
    pub fn submit_milestone(
        env: Env,
        escrow_id: u64,
        milestone_index: u32,
        evidence_hash: BytesN<32>,
        evidence_uri: Option<String>,
    ) -> Result<(), EscrowError> {
        let mut escrow = load_escrow(&env, escrow_id)?;
        escrow.vendor.require_auth();

        if !escrow.funded {
            return Err(EscrowError::NotFunded);
        }
        if escrow.status != EscrowStatus::Funded && escrow.status != EscrowStatus::Disputed {
            return Err(EscrowError::InvalidStatus);
        }

        if let Some(ref uri) = evidence_uri {
            if uri.len() > MAX_EVIDENCE_URI_LEN {
                return Err(EscrowError::EvidenceUriTooLong);
            }
        }

        let mut milestone = escrow
            .milestones
            .get(milestone_index)
            .ok_or(EscrowError::InvalidMilestoneIndex)?;

        if milestone.status != MilestoneStatus::Pending {
            return Err(EscrowError::InvalidMilestoneStatus);
        }

        milestone.status = MilestoneStatus::Submitted;
        milestone.evidence_hash = Some(evidence_hash.clone());
        milestone.evidence_uri = evidence_uri;
        escrow.milestones.set(milestone_index, milestone);
        save_escrow(&env, &escrow);

        env.events().publish(
            (symbol_short!("ms_sub"), escrow_id),
            (milestone_index, evidence_hash),
        );

        Ok(())
    }

    /// Buyer approves a submitted milestone, making it eligible for payment release.
    pub fn approve_milestone(
        env: Env,
        escrow_id: u64,
        milestone_index: u32,
    ) -> Result<(), EscrowError> {
        let mut escrow = load_escrow(&env, escrow_id)?;
        escrow.buyer.require_auth();

        if !escrow.funded {
            return Err(EscrowError::NotFunded);
        }

        let mut milestone = escrow
            .milestones
            .get(milestone_index)
            .ok_or(EscrowError::InvalidMilestoneIndex)?;

        if milestone.status != MilestoneStatus::Submitted {
            return Err(EscrowError::InvalidMilestoneStatus);
        }

        milestone.status = MilestoneStatus::Approved;
        escrow.milestones.set(milestone_index, milestone);
        save_escrow(&env, &escrow);

        env.events().publish(
            (symbol_short!("ms_appr"), escrow_id),
            milestone_index,
        );

        Ok(())
    }

    /// Buyer rejects a submitted milestone, returning it to `Pending` for resubmission.
    pub fn reject_milestone(
        env: Env,
        escrow_id: u64,
        milestone_index: u32,
    ) -> Result<(), EscrowError> {
        let mut escrow = load_escrow(&env, escrow_id)?;
        escrow.buyer.require_auth();

        if !escrow.funded {
            return Err(EscrowError::NotFunded);
        }

        let mut milestone = escrow
            .milestones
            .get(milestone_index)
            .ok_or(EscrowError::InvalidMilestoneIndex)?;

        if milestone.status != MilestoneStatus::Submitted {
            return Err(EscrowError::InvalidMilestoneStatus);
        }

        milestone.status = MilestoneStatus::Pending;
        milestone.rejection_count = milestone
            .rejection_count
            .checked_add(1)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        escrow.milestones.set(milestone_index, milestone);
        save_escrow(&env, &escrow);

        env.events().publish(
            (symbol_short!("ms_rej"), escrow_id),
            milestone_index,
        );

        Ok(())
    }

    /// Releases an approved milestone payment to the vendor.
    /// Enforces checks-effects-interactions and strict balance conservation.
    pub fn release_milestone(
        env: Env,
        escrow_id: u64,
        milestone_index: u32,
    ) -> Result<(), EscrowError> {
        let mut escrow = load_escrow(&env, escrow_id)?;
        escrow.buyer.require_auth();

        if !escrow.funded {
            return Err(EscrowError::NotFunded);
        }

        let mut milestone = escrow
            .milestones
            .get(milestone_index)
            .ok_or(EscrowError::InvalidMilestoneIndex)?;

        // Prevents duplicate release and approval bypass.
        if milestone.status != MilestoneStatus::Approved {
            return Err(EscrowError::InvalidMilestoneStatus);
        }

        let payout = milestone.amount;
        let new_released = escrow
            .released_amount
            .checked_add(payout)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        let accounted = new_released
            .checked_add(escrow.refunded_amount)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        if accounted > escrow.total_amount {
            return Err(EscrowError::InsufficientBalance);
        }

        milestone.status = MilestoneStatus::Released;
        milestone.settled_at = Some(env.ledger().timestamp());
        escrow.milestones.set(milestone_index, milestone);
        escrow.released_amount = new_released;
        escrow.status = compute_escrow_status(&escrow);
        save_escrow(&env, &escrow);

        let token_client = token::Client::new(&env, &escrow.token);
        token_client.transfer(&env.current_contract_address(), &escrow.vendor, &payout);

        env.events().publish(
            (symbol_short!("ms_rel"), escrow_id),
            (milestone_index, escrow.vendor, payout),
        );

        Ok(())
    }

    /// Convenience entrypoint for buyer to approve a submitted milestone and immediately release funds.
    pub fn approve_and_release(
        env: Env,
        escrow_id: u64,
        milestone_index: u32,
    ) -> Result<(), EscrowError> {
        let mut escrow = load_escrow(&env, escrow_id)?;
        escrow.buyer.require_auth();

        if !escrow.funded {
            return Err(EscrowError::NotFunded);
        }

        let mut milestone = escrow
            .milestones
            .get(milestone_index)
            .ok_or(EscrowError::InvalidMilestoneIndex)?;

        if milestone.status != MilestoneStatus::Submitted && milestone.status != MilestoneStatus::Approved {
            return Err(EscrowError::InvalidMilestoneStatus);
        }

        let payout = milestone.amount;
        let new_released = escrow
            .released_amount
            .checked_add(payout)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        let accounted = new_released
            .checked_add(escrow.refunded_amount)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        if accounted > escrow.total_amount {
            return Err(EscrowError::InsufficientBalance);
        }

        milestone.status = MilestoneStatus::Released;
        milestone.settled_at = Some(env.ledger().timestamp());
        escrow.milestones.set(milestone_index, milestone);
        escrow.released_amount = new_released;
        escrow.status = compute_escrow_status(&escrow);
        save_escrow(&env, &escrow);

        let token_client = token::Client::new(&env, &escrow.token);
        token_client.transfer(&env.current_contract_address(), &escrow.vendor, &payout);

        env.events().publish(
            (symbol_short!("ms_rel"), escrow_id),
            (milestone_index, escrow.vendor, payout),
        );

        Ok(())
    }

    /// Explicit refund policy:
    /// - Buyer may refund ONLY a `Pending` milestone once `ledger.timestamp >= due_ts`
    ///   (vendor failed to submit by deadline). Buyers CANNOT reclaim funds once a
    ///   milestone is `Submitted` — they must approve, reject, or raise a dispute.
    /// - Vendor may voluntarily refund a `Pending` or `Submitted` milestone at any time.
    pub fn refund_milestone(
        env: Env,
        caller: Address,
        escrow_id: u64,
        milestone_index: u32,
    ) -> Result<(), EscrowError> {
        caller.require_auth();

        let mut escrow = load_escrow(&env, escrow_id)?;
        if !escrow.funded {
            return Err(EscrowError::NotFunded);
        }

        let is_buyer = caller == escrow.buyer;
        let is_vendor = caller == escrow.vendor;
        if !is_buyer && !is_vendor {
            return Err(EscrowError::Unauthorized);
        }

        let mut milestone = escrow
            .milestones
            .get(milestone_index)
            .ok_or(EscrowError::InvalidMilestoneIndex)?;

        if is_buyer {
            if milestone.status != MilestoneStatus::Pending {
                return Err(EscrowError::InvalidMilestoneStatus);
            }
            if env.ledger().timestamp() < milestone.due_ts {
                return Err(EscrowError::RefundNotAllowedYet);
            }
        } else if milestone.status != MilestoneStatus::Pending
            && milestone.status != MilestoneStatus::Submitted
        {
            return Err(EscrowError::InvalidMilestoneStatus);
        }

        let refund_amount = milestone.amount;
        let new_refunded = escrow
            .refunded_amount
            .checked_add(refund_amount)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        let accounted = escrow
            .released_amount
            .checked_add(new_refunded)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        if accounted > escrow.total_amount {
            return Err(EscrowError::InsufficientBalance);
        }

        milestone.status = MilestoneStatus::Refunded;
        milestone.settled_at = Some(env.ledger().timestamp());
        escrow.milestones.set(milestone_index, milestone);
        escrow.refunded_amount = new_refunded;
        escrow.status = compute_escrow_status(&escrow);
        save_escrow(&env, &escrow);

        let token_client = token::Client::new(&env, &escrow.token);
        token_client.transfer(&env.current_contract_address(), &escrow.buyer, &refund_amount);

        env.events().publish(
            (symbol_short!("ms_ref"), escrow_id),
            (milestone_index, escrow.buyer, refund_amount),
        );

        Ok(())
    }

    /// Raises a dispute on an unsettled milestone. Requires an arbiter to be configured.
    pub fn raise_dispute(
        env: Env,
        caller: Address,
        escrow_id: u64,
        milestone_index: u32,
    ) -> Result<(), EscrowError> {
        caller.require_auth();

        let mut escrow = load_escrow(&env, escrow_id)?;
        if !escrow.funded {
            return Err(EscrowError::NotFunded);
        }
        if escrow.arbiter.is_none() {
            return Err(EscrowError::ArbiterNotConfigured);
        }
        if caller != escrow.buyer && caller != escrow.vendor {
            return Err(EscrowError::Unauthorized);
        }

        let mut milestone = escrow
            .milestones
            .get(milestone_index)
            .ok_or(EscrowError::InvalidMilestoneIndex)?;

        if milestone.status != MilestoneStatus::Pending
            && milestone.status != MilestoneStatus::Submitted
            && milestone.status != MilestoneStatus::Approved
        {
            return Err(EscrowError::InvalidMilestoneStatus);
        }

        milestone.status = MilestoneStatus::Disputed;
        milestone.disputed_by = Some(caller.clone());
        escrow.milestones.set(milestone_index, milestone);
        escrow.status = EscrowStatus::Disputed;
        save_escrow(&env, &escrow);

        env.events().publish(
            (symbol_short!("ms_disp"), escrow_id),
            (milestone_index, caller),
        );

        Ok(())
    }

    /// Authorized arbiter resolves a disputed milestone by releasing to vendor or refunding buyer.
    pub fn resolve_dispute(
        env: Env,
        escrow_id: u64,
        milestone_index: u32,
        release_to_vendor: bool,
    ) -> Result<(), EscrowError> {
        let mut escrow = load_escrow(&env, escrow_id)?;
        let arbiter = escrow
            .arbiter
            .clone()
            .ok_or(EscrowError::ArbiterNotConfigured)?;
        arbiter.require_auth();

        let mut milestone = escrow
            .milestones
            .get(milestone_index)
            .ok_or(EscrowError::InvalidMilestoneIndex)?;

        if milestone.status != MilestoneStatus::Disputed {
            return Err(EscrowError::InvalidMilestoneStatus);
        }

        let amount = milestone.amount;
        let recipient = if release_to_vendor {
            let new_released = escrow
                .released_amount
                .checked_add(amount)
                .ok_or(EscrowError::ArithmeticOverflow)?;
            if new_released
                .checked_add(escrow.refunded_amount)
                .ok_or(EscrowError::ArithmeticOverflow)?
                > escrow.total_amount
            {
                return Err(EscrowError::InsufficientBalance);
            }
            escrow.released_amount = new_released;
            milestone.status = MilestoneStatus::Released;
            escrow.vendor.clone()
        } else {
            let new_refunded = escrow
                .refunded_amount
                .checked_add(amount)
                .ok_or(EscrowError::ArithmeticOverflow)?;
            if escrow
                .released_amount
                .checked_add(new_refunded)
                .ok_or(EscrowError::ArithmeticOverflow)?
                > escrow.total_amount
            {
                return Err(EscrowError::InsufficientBalance);
            }
            escrow.refunded_amount = new_refunded;
            milestone.status = MilestoneStatus::Refunded;
            escrow.buyer.clone()
        };

        milestone.settled_at = Some(env.ledger().timestamp());
        escrow.milestones.set(milestone_index, milestone);
        escrow.status = compute_escrow_status(&escrow);
        save_escrow(&env, &escrow);

        let token_client = token::Client::new(&env, &escrow.token);
        token_client.transfer(&env.current_contract_address(), &recipient, &amount);

        env.events().publish(
            (symbol_short!("ds_res"), escrow_id),
            (milestone_index, recipient, amount, release_to_vendor),
        );

        Ok(())
    }

    /// Read-only getter returning the authoritative on-chain escrow state.
    pub fn get_escrow(env: Env, escrow_id: u64) -> Result<Escrow, EscrowError> {
        load_escrow(&env, escrow_id)
    }
}

fn compute_escrow_status(escrow: &Escrow) -> EscrowStatus {
    let mut has_disputed = false;
    let mut all_settled = true;
    let mut all_released = true;

    for i in 0..escrow.milestones.len() {
        if let Some(m) = escrow.milestones.get(i) {
            match m.status {
                MilestoneStatus::Disputed => {
                    has_disputed = true;
                    all_settled = false;
                    all_released = false;
                }
                MilestoneStatus::Released => {}
                MilestoneStatus::Refunded => {
                    all_released = false;
                }
                _ => {
                    all_settled = false;
                    all_released = false;
                }
            }
        }
    }

    if all_settled {
        if all_released {
            EscrowStatus::Completed
        } else {
            EscrowStatus::Closed
        }
    } else if has_disputed {
        EscrowStatus::Disputed
    } else if escrow.funded {
        EscrowStatus::Funded
    } else {
        EscrowStatus::Created
    }
}
