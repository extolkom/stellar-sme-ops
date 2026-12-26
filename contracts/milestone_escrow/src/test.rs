use crate::types::{EscrowError, EscrowStatus, MilestoneStatus};
use crate::{MilestoneEscrowContract, MilestoneEscrowContractClient};
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::{token, vec, Address, BytesN, Env, String};

struct TestContext<'a> {
    env: Env,
    buyer: Address,
    vendor: Address,
    arbiter: Address,
    outsider: Address,
    token_id: Address,
    token_client: token::Client<'a>,
    contract_id: Address,
    client: MilestoneEscrowContractClient<'a>,
}

fn setup<'a>(buyer_balance: i128) -> TestContext<'a> {
    let env = Env::default();
    env.mock_all_auths();

    let buyer = Address::generate(&env);
    let vendor = Address::generate(&env);
    let arbiter = Address::generate(&env);
    let outsider = Address::generate(&env);
    let token_admin = Address::generate(&env);

    let sac = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac.address();
    let token_admin_client = token::StellarAssetClient::new(&env, &token_id);
    let token_client = token::Client::new(&env, &token_id);
    if buyer_balance > 0 {
        token_admin_client.mint(&buyer, &buyer_balance);
    }

    let contract_id = env.register(MilestoneEscrowContract, ());
    let client = MilestoneEscrowContractClient::new(&env, &contract_id);

    TestContext {
        env,
        buyer,
        vendor,
        arbiter,
        outsider,
        token_id,
        token_client,
        contract_id,
        client,
    }
}

fn sample_hash(env: &Env, byte: u8) -> BytesN<32> {
    BytesN::from_array(env, &[byte; 32])
}

#[test]
fn test_full_happy_path_and_balance_conservation() {
    let ctx = setup(1_000_000_000);
    let amounts = vec![&ctx.env, 300_000_000i128, 700_000_000i128];
    let dues = vec![&ctx.env, 1_700_000_000u64, 1_800_000_000u64];

    let escrow_id = ctx.client.create_escrow(
        &ctx.buyer,
        &ctx.vendor,
        &Some(ctx.arbiter.clone()),
        &ctx.token_id,
        &amounts,
        &dues,
    );
    assert_eq!(escrow_id, 1);
    assert_eq!(ctx.client.escrow_count(), 1);

    ctx.client.fund_escrow(&escrow_id);
    assert_eq!(ctx.token_client.balance(&ctx.contract_id), 1_000_000_000);
    assert_eq!(ctx.token_client.balance(&ctx.buyer), 0);

    // Submit & approve milestone 0, then release
    ctx.client.submit_milestone(
        &escrow_id,
        &0,
        &sample_hash(&ctx.env, 7),
        &Some(String::from_str(&ctx.env, "inv-001")),
    );
    ctx.client.approve_milestone(&escrow_id, &0);
    ctx.client.release_milestone(&escrow_id, &0);

    assert_eq!(ctx.token_client.balance(&ctx.vendor), 300_000_000);
    assert_eq!(ctx.token_client.balance(&ctx.contract_id), 700_000_000);

    // Submit milestone 1 and use approve_and_release
    ctx.client.submit_milestone(
        &escrow_id,
        &1,
        &sample_hash(&ctx.env, 9),
        &None,
    );
    ctx.client.approve_and_release(&escrow_id, &1);

    let escrow = ctx.client.get_escrow(&escrow_id);
    assert_eq!(escrow.status, EscrowStatus::Completed);
    assert_eq!(escrow.released_amount, 1_000_000_000);
    assert_eq!(escrow.refunded_amount, 0);
    assert_eq!(ctx.token_client.balance(&ctx.vendor), 1_000_000_000);
    assert_eq!(ctx.token_client.balance(&ctx.contract_id), 0);
}

#[test]
fn test_reject_and_resubmit_milestone() {
    let ctx = setup(500_000_000);
    let escrow_id = ctx.client.create_escrow(
        &ctx.buyer,
        &ctx.vendor,
        &None,
        &ctx.token_id,
        &vec![&ctx.env, 500_000_000i128],
        &vec![&ctx.env, 2_000_000_000u64],
    );
    ctx.client.fund_escrow(&escrow_id);
    ctx.client
        .submit_milestone(&escrow_id, &0, &sample_hash(&ctx.env, 1), &None);
    ctx.client.reject_milestone(&escrow_id, &0);

    let after_reject = ctx.client.get_escrow(&escrow_id);
    let m0 = after_reject.milestones.get(0).unwrap();
    assert_eq!(m0.status, MilestoneStatus::Pending);
    assert_eq!(m0.rejection_count, 1);

    ctx.client
        .submit_milestone(&escrow_id, &0, &sample_hash(&ctx.env, 2), &None);
    ctx.client.approve_milestone(&escrow_id, &0);
    ctx.client.release_milestone(&escrow_id, &0);
    assert_eq!(ctx.client.get_escrow(&escrow_id).status, EscrowStatus::Completed);
}

#[test]
fn test_prevents_duplicate_funding() {
    let ctx = setup(1_000_000_000);
    let escrow_id = ctx.client.create_escrow(
        &ctx.buyer,
        &ctx.vendor,
        &None,
        &ctx.token_id,
        &vec![&ctx.env, 500_000_000i128],
        &vec![&ctx.env, 2_000_000_000u64],
    );
    ctx.client.fund_escrow(&escrow_id);
    let res = ctx.client.try_fund_escrow(&escrow_id);
    assert_eq!(res, Err(Ok(EscrowError::AlreadyFunded)));
}

#[test]
fn test_prevents_duplicate_release_and_approval_bypass() {
    let ctx = setup(500_000_000);
    let escrow_id = ctx.client.create_escrow(
        &ctx.buyer,
        &ctx.vendor,
        &None,
        &ctx.token_id,
        &vec![&ctx.env, 500_000_000i128],
        &vec![&ctx.env, 2_000_000_000u64],
    );
    ctx.client.fund_escrow(&escrow_id);

    // Cannot release while Pending (approval bypass)
    assert_eq!(
        ctx.client.try_release_milestone(&escrow_id, &0),
        Err(Ok(EscrowError::InvalidMilestoneStatus))
    );

    ctx.client
        .submit_milestone(&escrow_id, &0, &sample_hash(&ctx.env, 3), &None);
    // Cannot release while only Submitted
    assert_eq!(
        ctx.client.try_release_milestone(&escrow_id, &0),
        Err(Ok(EscrowError::InvalidMilestoneStatus))
    );

    ctx.client.approve_milestone(&escrow_id, &0);
    ctx.client.release_milestone(&escrow_id, &0);

    // Cannot release twice
    assert_eq!(
        ctx.client.try_release_milestone(&escrow_id, &0),
        Err(Ok(EscrowError::InvalidMilestoneStatus))
    );
}

#[test]
fn test_invalid_amounts_and_insufficient_funding() {
    let ctx = setup(100);
    // Zero amount rejected
    assert_eq!(
        ctx.client.try_create_escrow(
            &ctx.buyer,
            &ctx.vendor,
            &None,
            &ctx.token_id,
            &vec![&ctx.env, 0i128],
            &vec![&ctx.env, 100u64],
        ),
        Err(Ok(EscrowError::InvalidAmount))
    );

    // Negative amount rejected
    assert_eq!(
        ctx.client.try_create_escrow(
            &ctx.buyer,
            &ctx.vendor,
            &None,
            &ctx.token_id,
            &vec![&ctx.env, -50i128],
            &vec![&ctx.env, 100u64],
        ),
        Err(Ok(EscrowError::InvalidAmount))
    );

    // Buyer == Vendor rejected
    assert_eq!(
        ctx.client.try_create_escrow(
            &ctx.buyer,
            &ctx.buyer,
            &None,
            &ctx.token_id,
            &vec![&ctx.env, 50i128],
            &vec![&ctx.env, 100u64],
        ),
        Err(Ok(EscrowError::InvalidParties))
    );

    // Insufficient buyer balance rejected
    let escrow_id = ctx.client.create_escrow(
        &ctx.buyer,
        &ctx.vendor,
        &None,
        &ctx.token_id,
        &vec![&ctx.env, 500i128],
        &vec![&ctx.env, 100u64],
    );
    assert_eq!(
        ctx.client.try_fund_escrow(&escrow_id),
        Err(Ok(EscrowError::InsufficientBalance))
    );
}

#[test]
fn test_dispute_and_arbiter_resolution() {
    let ctx = setup(400_000_000);
    let escrow_id = ctx.client.create_escrow(
        &ctx.buyer,
        &ctx.vendor,
        &Some(ctx.arbiter.clone()),
        &ctx.token_id,
        &vec![&ctx.env, 200_000_000i128, 200_000_000i128],
        &vec![&ctx.env, 1_000u64, 2_000u64],
    );
    ctx.client.fund_escrow(&escrow_id);
    ctx.client
        .submit_milestone(&escrow_id, &0, &sample_hash(&ctx.env, 5), &None);
    ctx.client.raise_dispute(&ctx.buyer, &escrow_id, &0);
    assert_eq!(ctx.client.get_escrow(&escrow_id).status, EscrowStatus::Disputed);

    // Resolve milestone 0 in favor of buyer (refund)
    ctx.client.resolve_dispute(&escrow_id, &0, &false);
    assert_eq!(ctx.token_client.balance(&ctx.buyer), 200_000_000);

    // Resolve milestone 1 via dispute in favor of vendor
    ctx.client.raise_dispute(&ctx.vendor, &escrow_id, &1);
    ctx.client.resolve_dispute(&escrow_id, &1, &true);
    assert_eq!(ctx.token_client.balance(&ctx.vendor), 200_000_000);
    assert_eq!(ctx.token_client.balance(&ctx.contract_id), 0);

    let final_state = ctx.client.get_escrow(&escrow_id);
    assert_eq!(final_state.status, EscrowStatus::Closed);
    assert_eq!(final_state.released_amount, 200_000_000);
    assert_eq!(final_state.refunded_amount, 200_000_000);
}

#[test]
fn test_refund_safety_and_unauthorized_caller() {
    let ctx = setup(300_000_000);
    let escrow_id = ctx.client.create_escrow(
        &ctx.buyer,
        &ctx.vendor,
        &None,
        &ctx.token_id,
        &vec![&ctx.env, 300_000_000i128],
        &vec![&ctx.env, 5_000u64],
    );
    ctx.client.fund_escrow(&escrow_id);

    // Outsider cannot refund
    assert_eq!(
        ctx.client.try_refund_milestone(&ctx.outsider, &escrow_id, &0),
        Err(Ok(EscrowError::Unauthorized))
    );

    // Buyer cannot refund before due_ts
    ctx.env.ledger().with_mut(|l| l.timestamp = 4_999);
    assert_eq!(
        ctx.client.try_refund_milestone(&ctx.buyer, &escrow_id, &0),
        Err(Ok(EscrowError::RefundNotAllowedYet))
    );

    // Buyer CAN refund once due_ts is reached
    ctx.env.ledger().with_mut(|l| l.timestamp = 5_000);
    ctx.client.refund_milestone(&ctx.buyer, &escrow_id, &0);
    assert_eq!(ctx.token_client.balance(&ctx.buyer), 300_000_000);
    assert_eq!(ctx.token_client.balance(&ctx.contract_id), 0);
}

#[test]
fn test_buyer_cannot_refund_submitted_milestone_after_deadline() {
    let ctx = setup(300_000_000);
    let escrow_id = ctx.client.create_escrow(
        &ctx.buyer,
        &ctx.vendor,
        &Some(ctx.arbiter.clone()),
        &ctx.token_id,
        &vec![&ctx.env, 300_000_000i128],
        &vec![&ctx.env, 5_000u64],
    );
    ctx.client.fund_escrow(&escrow_id);

    // Vendor submits before deadline
    ctx.env.ledger().with_mut(|l| l.timestamp = 4_000);
    ctx.client
        .submit_milestone(&escrow_id, &0, &sample_hash(&ctx.env, 42), &None);

    // Deadline passes: buyer MUST NOT be allowed to reclaim already-submitted milestone
    ctx.env.ledger().with_mut(|l| l.timestamp = 6_000);
    assert_eq!(
        ctx.client.try_refund_milestone(&ctx.buyer, &escrow_id, &0),
        Err(Ok(EscrowError::InvalidMilestoneStatus))
    );

    // Funds remain safely locked in contract
    assert_eq!(ctx.token_client.balance(&ctx.contract_id), 300_000_000);
    assert_eq!(ctx.token_client.balance(&ctx.buyer), 0);
}

#[test]
fn test_vendor_can_voluntarily_refund_submitted_milestone() {
    let ctx = setup(250_000_000);
    let escrow_id = ctx.client.create_escrow(
        &ctx.buyer,
        &ctx.vendor,
        &None,
        &ctx.token_id,
        &vec![&ctx.env, 250_000_000i128],
        &vec![&ctx.env, 9_000u64],
    );
    ctx.client.fund_escrow(&escrow_id);
    ctx.client
        .submit_milestone(&escrow_id, &0, &sample_hash(&ctx.env, 11), &None);

    ctx.client.refund_milestone(&ctx.vendor, &escrow_id, &0);
    assert_eq!(ctx.token_client.balance(&ctx.buyer), 250_000_000);
    assert_eq!(ctx.token_client.balance(&ctx.contract_id), 0);
    assert_eq!(ctx.client.get_escrow(&escrow_id).status, EscrowStatus::Closed);
}

#[test]
fn test_arbiter_cannot_be_buyer_or_vendor() {
    let ctx = setup(100_000_000);
    assert_eq!(
        ctx.client.try_create_escrow(
            &ctx.buyer,
            &ctx.vendor,
            &Some(ctx.buyer.clone()),
            &ctx.token_id,
            &vec![&ctx.env, 100_000_000i128],
            &vec![&ctx.env, 5_000u64],
        ),
        Err(Ok(EscrowError::InvalidParties))
    );
    assert_eq!(
        ctx.client.try_create_escrow(
            &ctx.buyer,
            &ctx.vendor,
            &Some(ctx.vendor.clone()),
            &ctx.token_id,
            &vec![&ctx.env, 100_000_000i128],
            &vec![&ctx.env, 5_000u64],
        ),
        Err(Ok(EscrowError::InvalidParties))
    );
}
