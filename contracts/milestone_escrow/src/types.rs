use soroban_sdk::{contracterror, contracttype, Address, BytesN, String, Vec};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum EscrowError {
    EscrowNotFound = 1,
    InvalidMilestones = 2,
    InvalidAmount = 3,
    InvalidParties = 4,
    InvalidStatus = 5,
    InvalidMilestoneIndex = 6,
    InvalidMilestoneStatus = 7,
    AlreadyFunded = 8,
    NotFunded = 9,
    Unauthorized = 10,
    ArithmeticOverflow = 11,
    InsufficientBalance = 12,
    RefundNotAllowedYet = 13,
    ArbiterNotConfigured = 14,
    EvidenceUriTooLong = 15,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum EscrowStatus {
    Created = 0,
    Funded = 1,
    Disputed = 2,
    Completed = 3,
    Closed = 4,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum MilestoneStatus {
    Pending = 0,
    Submitted = 1,
    Approved = 2,
    Released = 3,
    Disputed = 4,
    Refunded = 5,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Milestone {
    pub amount: i128,
    pub due_ts: u64,
    pub status: MilestoneStatus,
    pub evidence_hash: Option<BytesN<32>>,
    pub evidence_uri: Option<String>,
    pub rejection_count: u32,
    pub disputed_by: Option<Address>,
    pub settled_at: Option<u64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Escrow {
    pub id: u64,
    pub buyer: Address,
    pub vendor: Address,
    pub arbiter: Option<Address>,
    pub token: Address,
    pub total_amount: i128,
    pub released_amount: i128,
    pub refunded_amount: i128,
    pub funded: bool,
    pub status: EscrowStatus,
    pub created_at: u64,
    pub milestones: Vec<Milestone>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    EscrowCounter,
    Escrow(u64),
}
