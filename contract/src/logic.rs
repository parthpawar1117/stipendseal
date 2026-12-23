//! Pure logic: input validation, caller rules, keys and the band. Nothing
//! here touches the host, so it all runs under `cargo test`.
//!
//! Privacy rules this module enforces:
//! - a value is bounded per metric and stipends are rounded to the nearest
//!   ₹1,000 before they are stored, so the vault never holds an exact figure;
//! - nothing about a batch is answered until [`MIN_ENTRIES`] students joined;
//! - the only answer is a coarse band (top 10 / 25 / 50 %, bottom 50 %) and
//!   the head-count, never a value, a rank or another student's entry;
//! - errors name the field that was wrong, never the value that was sent.

use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec::Vec;
use core::fmt;

use serde::{Deserialize, Serialize};

pub const MAP_TAIL: &str = "stipendseal";
/// No answer about a batch until this many students have sealed a value.
pub const MIN_ENTRIES: usize = 5;
const STIPEND_MAX: u32 = 500_000; // ₹ per month
const STIPEND_STEP: u32 = 1_000;
const CGPA_MAX: u32 = 100; // tenths: 10.0
const CTC_MAX: u32 = 1_000; // tenths of LPA: 100.0 LPA
const SCAN_LIMIT: u32 = 10_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Metric {
    /// Internship stipend, ₹ per month.
    Stipend,
    /// CGPA in tenths (8.7 → 87).
    Cgpa,
    /// Placement CTC in tenths of a lakh per annum (12.5 LPA → 125).
    Ctc,
}

impl Metric {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Stipend => "stipend",
            Self::Cgpa => "cgpa",
            Self::Ctc => "ctc",
        }
    }

    fn normalise(self, value: u32) -> Result<u32, SealError> {
        let max = match self {
            Self::Stipend => STIPEND_MAX,
            Self::Cgpa => CGPA_MAX,
            Self::Ctc => CTC_MAX,
        };
        if value > max {
            return Err(SealError::InvalidInput(format!("value: out of range for {}", self.as_str())));
        }
        Ok(match self {
            Self::Stipend => (value + STIPEND_STEP / 2) / STIPEND_STEP * STIPEND_STEP,
            Self::Cgpa | Self::Ctc => value,
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Submission {
    pub group: String,
    pub metric: Metric,
    pub value: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Query {
    pub group: String,
    pub metric: Metric,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum Band {
    #[serde(rename = "top_10")]
    Top10,
    #[serde(rename = "top_25")]
    Top25,
    #[serde(rename = "top_50")]
    Top50,
    #[serde(rename = "bottom_50")]
    Bottom50,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Standing {
    /// Too few students yet: only the head-count is told.
    Pending { joined: usize, needed: usize },
    /// Enough students: the caller's band and the head-count.
    Ready { joined: usize, band: Band },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SealError {
    NoCallingUser,
    DelegatedCallerNotAllowed,
    InvalidInput(String),
    NotSubmitted,
    CorruptEntry,
}

impl fmt::Display for SealError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NoCallingUser => f.write_str("no calling user: call this contract through an authenticated T3N session"),
            Self::DelegatedCallerNotAllowed => f.write_str("only the student can do this for themselves; an agent cannot"),
            Self::InvalidInput(e) => write!(f, "invalid input: {e}"),
            Self::NotSubmitted => f.write_str("seal your own value for this batch first"),
            Self::CorruptEntry => f.write_str("a stored entry could not be read"),
        }
    }
}

/// `submit` and `forget`: only the student, acting for themselves.
pub fn self_only(calling_user: Option<&[u8]>, is_delegated: bool) -> Result<Vec<u8>, SealError> {
    let user = calling_user.ok_or(SealError::NoCallingUser)?;
    if is_delegated {
        return Err(SealError::DelegatedCallerNotAllowed);
    }
    Ok(user.to_vec())
}

/// `standing`: the student, or an agent they granted. On a delegated call
/// the host sets `calling-user-did` to the student who granted it, so the
/// agent can only ever ask about that student.
pub fn subject(calling_user: Option<&[u8]>) -> Result<Vec<u8>, SealError> {
    calling_user.map(<[u8]>::to_vec).ok_or(SealError::NoCallingUser)
}

/// serde's own messages can quote what was sent, so only the position is kept.
fn json_error(e: serde_json::Error) -> SealError {
    SealError::InvalidInput(format!("not the expected JSON (line {}, column {})", e.line(), e.column()))
}

pub fn parse_submit(bytes: &[u8]) -> Result<Submission, SealError> {
    let mut s: Submission = serde_json::from_slice(bytes).map_err(json_error)?;
    validate_group(&s.group)?;
    s.value = s.metric.normalise(s.value)?;
    Ok(s)
}

pub fn parse_query(bytes: &[u8]) -> Result<Query, SealError> {
    let q: Query = serde_json::from_slice(bytes).map_err(json_error)?;
    validate_group(&q.group)?;
    Ok(q)
}

/// 3 to 40 characters of a-z, 0-9 and '-', starting with a letter or digit.
/// No '/', so one batch's key range can never reach into another's.
fn validate_group(group: &str) -> Result<(), SealError> {
    let ok_len = (3..=40).contains(&group.len());
    let ok_chars = group.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    let ok_start = group.bytes().next().is_some_and(|b| b != b'-');
    if ok_len && ok_chars && ok_start {
        Ok(())
    } else {
        Err(SealError::InvalidInput("group: use 3-40 lowercase letters, digits or '-'".to_string()))
    }
}

/// `<group>/<metric>/<hex DID>`: one entry per student per batch and metric.
pub fn entry_key(group: &str, metric: Metric, did: &[u8]) -> Vec<u8> {
    format!("{group}/{}/{}", metric.as_str(), hex::encode(did)).into_bytes()
}

/// Half-open `[start, end)` covering every entry of one batch and metric.
/// '0' is the byte after '/', so the range ends exactly where the prefix does.
pub fn range(group: &str, metric: Metric) -> (Vec<u8>, Vec<u8>) {
    let m = metric.as_str();
    (format!("{group}/{m}/").into_bytes(), format!("{group}/{m}0").into_bytes())
}

pub const fn scan_limit() -> u32 {
    SCAN_LIMIT
}

pub fn encode_value(value: u32) -> Vec<u8> {
    value.to_string().into_bytes()
}

pub fn decode_value(bytes: &[u8]) -> Result<u32, SealError> {
    core::str::from_utf8(bytes).ok().and_then(|s| s.parse().ok()).ok_or(SealError::CorruptEntry)
}

/// The caller's band among `all` (which includes the caller's own value).
pub fn standing(mine: u32, all: &[u32]) -> Standing {
    let joined = all.len();
    if joined < MIN_ENTRIES {
        return Standing::Pending { joined, needed: MIN_ENTRIES - joined };
    }
    let above = all.iter().filter(|v| **v > mine).count();
    let band = if above * 100 < joined * 10 {
        Band::Top10
    } else if above * 100 < joined * 25 {
        Band::Top25
    } else if above * 100 < joined * 50 {
        Band::Top50
    } else {
        Band::Bottom50
    };
    Standing::Ready { joined, band }
}

pub fn standing_value(s: &Standing) -> serde_json::Value {
    match s {
        Standing::Pending { joined, needed } => serde_json::json!({ "ready": false, "joined": joined, "needed": needed }),
        Standing::Ready { joined, band } => serde_json::json!({ "ready": true, "joined": joined, "band": band }),
    }
}

pub fn standing_json(s: &Standing) -> String {
    standing_value(s).to_string()
}

/// `custom` labels for the activity log: operation, batch, metric, head-count
/// and whether the batch is unlocked. Flat strings (the node's format); the
/// batch code is a shared invite code, and no sealed value is ever included.
pub fn labels(op: &str, group: &str, metric: Metric, s: &Standing) -> serde_json::Value {
    let (joined, ready) = match s {
        Standing::Pending { joined, .. } => (*joined, false),
        Standing::Ready { joined, .. } => (*joined, true),
    };
    serde_json::json!({
        "seal_op": op,
        "group": group,
        "metric": metric.as_str(),
        "joined": joined.to_string(),
        "ready": ready.to_string(),
    })
}
