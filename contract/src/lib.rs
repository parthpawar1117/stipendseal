//! `z:<tenant>:stipendseal`: students seal a stipend, CGPA or placement CTC
//! for their batch and learn only their band once 5+ have joined.
//!
//! Map (create it before first use, read/write for this contract only):
//! - `stipendseal`: `<group>/<metric>/<hex DID>` → the rounded value.

extern crate alloc;

pub mod logic;

#[cfg(target_arch = "wasm32")]
mod guest {
    use alloc::format;
    use alloc::string::{String, ToString};
    use alloc::vec::Vec;

    use serde_json::json;

    use super::logic::{self, Metric, SealError};

    wit_bindgen::generate!({
        world: "stipendseal",
        path: "wit",
        generate_all,
    });

    use exports::z::stipendseal::contracts::{GenericInput, Guest};
    use host::interfaces::{kv_store, logging};
    use host::tenant::tenant_context;

    fn seal_map() -> String {
        format!("z:{}:{}", hex::encode(tenant_context::tenant_did()), logic::MAP_TAIL)
    }

    fn input(req: &GenericInput) -> Result<&[u8], String> {
        req.input.as_deref().ok_or_else(|| SealError::InvalidInput("missing input".to_string()).to_string())
    }

    fn err(e: SealError) -> String {
        e.to_string()
    }

    /// Every value sealed for one batch and metric, the caller's included.
    fn batch_values(map: &str, group: &str, metric: Metric) -> Result<Vec<u32>, String> {
        let (start, end) = logic::range(group, metric);
        kv_store::scan(map, &start, &end, logic::scan_limit())?
            .iter()
            .map(|(_, v)| logic::decode_value(v).map_err(err))
            .collect()
    }

    /// The answer plus `custom` labels, which the node lifts into the
    /// activity log. Labels carry the operation, batch, metric and head-count,
    /// never a value.
    fn answer(op: &str, group: &str, metric: Metric, standing: &logic::Standing) -> Result<Vec<u8>, String> {
        let mut body = logic::standing_value(standing);
        body["custom"] = logic::labels(op, group, metric, standing);
        serde_json::to_vec(&body).map_err(|e| e.to_string())
    }

    struct Component;

    impl Guest for Component {
        fn submit(req: GenericInput) -> Result<Vec<u8>, String> {
            let did = logic::self_only(tenant_context::calling_user_did().as_deref(), tenant_context::is_delegated()).map_err(err)?;
            let s = logic::parse_submit(input(&req)?).map_err(err)?;
            let map = seal_map();
            kv_store::put(&map, &logic::entry_key(&s.group, s.metric, &did), &logic::encode_value(s.value))?;
            logging::info("submit: value sealed")?; // never log a value
            // Answer straight away, so the student needs one call, not two.
            let all = batch_values(&map, &s.group, s.metric)?;
            answer("submit", &s.group, s.metric, &logic::standing(s.value, &all))
        }

        fn standing(req: GenericInput) -> Result<Vec<u8>, String> {
            let did = logic::subject(tenant_context::calling_user_did().as_deref()).map_err(err)?;
            let q = logic::parse_query(input(&req)?).map_err(err)?;
            let map = seal_map();
            let own = kv_store::get(&map, &logic::entry_key(&q.group, q.metric, &did))?.ok_or_else(|| err(SealError::NotSubmitted))?;
            let mine = logic::decode_value(&own).map_err(err)?;
            let all = batch_values(&map, &q.group, q.metric)?;
            answer("standing", &q.group, q.metric, &logic::standing(mine, &all))
        }

        fn forget(req: GenericInput) -> Result<Vec<u8>, String> {
            let did = logic::self_only(tenant_context::calling_user_did().as_deref(), tenant_context::is_delegated()).map_err(err)?;
            let q = logic::parse_query(input(&req)?).map_err(err)?;
            let map = seal_map();
            let deleted = kv_store::delete(&map, &logic::entry_key(&q.group, q.metric, &did))?;
            logging::info("forget: value deleted")?;
            // Re-count so the dashboard's head-count drops with the deletion.
            let left = batch_values(&map, &q.group, q.metric)?;
            let joined = left.len().to_string();
            let ready = (left.len() >= logic::MIN_ENTRIES).to_string();
            serde_json::to_vec(&json!({ "deleted": deleted, "custom": {
                "seal_op": "forget", "group": q.group, "metric": q.metric.as_str(), "joined": joined, "ready": ready } }))
                .map_err(|e| e.to_string())
        }
    }

    export!(Component);
}
