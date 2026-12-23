use stipendseal::logic::*;

const ME: &[u8] = &[0x11; 20];

fn submit(json: &str) -> Result<Submission, SealError> {
    parse_submit(json.as_bytes())
}

fn query(json: &str) -> Result<Query, SealError> {
    parse_query(json.as_bytes())
}

// ---------- input: what may be sealed ----------

#[test]
fn accepts_a_stipend_and_rounds_it_to_the_nearest_thousand() {
    let s = submit(r#"{"group":"vu-aiml-2028","metric":"stipend","value":12499}"#).unwrap();
    assert_eq!(s.group, "vu-aiml-2028");
    assert_eq!(s.metric, Metric::Stipend);
    assert_eq!(s.value, 12_000);
    assert_eq!(submit(r#"{"group":"vu-aiml-2028","metric":"stipend","value":12500}"#).unwrap().value, 13_000);
}

#[test]
fn cgpa_and_ctc_are_sent_in_tenths_and_kept_as_is() {
    assert_eq!(submit(r#"{"group":"vu-aiml-2028","metric":"cgpa","value":87}"#).unwrap().value, 87);
    assert_eq!(submit(r#"{"group":"vu-aiml-2028","metric":"ctc","value":125}"#).unwrap().value, 125);
}

#[test]
fn values_outside_each_metric_range_are_refused() {
    for json in [
        r#"{"group":"vu-aiml-2028","metric":"stipend","value":500001}"#,
        r#"{"group":"vu-aiml-2028","metric":"cgpa","value":101}"#,
        r#"{"group":"vu-aiml-2028","metric":"ctc","value":1001}"#,
    ] {
        assert!(matches!(submit(json), Err(SealError::InvalidInput(_))), "{json}");
    }
}

#[test]
fn group_codes_are_short_lowercase_slugs() {
    for bad in ["", "ab", "VU-AIML", "vu/aiml", "vu aiml", "-vu", &"a".repeat(41)] {
        let json = format!(r#"{{"group":"{bad}","metric":"cgpa","value":80}}"#);
        assert!(matches!(submit(&json), Err(SealError::InvalidInput(_))), "{bad:?} should be refused");
    }
    assert!(submit(r#"{"group":"abc","metric":"cgpa","value":80}"#).is_ok());
}

#[test]
fn unknown_metrics_and_extra_fields_are_refused() {
    assert!(submit(r#"{"group":"vu-aiml-2028","metric":"salary","value":80}"#).is_err());
    assert!(submit(r#"{"group":"vu-aiml-2028","metric":"cgpa","value":80,"name":"Riya"}"#).is_err());
    assert!(query(r#"{"group":"vu-aiml-2028","metric":"cgpa","value":80}"#).is_err());
}

#[test]
fn errors_never_repeat_the_value_that_was_sent() {
    let err = submit(r#"{"group":"vu-aiml-2028","metric":"stipend","value":987654}"#).unwrap_err().to_string();
    assert!(!err.contains("987654"), "{err}");
    let err = submit(r#"{"group":"vu-aiml-2028","metric":"stipend","value":"987654"}"#).unwrap_err().to_string();
    assert!(!err.contains("987654"), "{err}");
}

// ---------- callers ----------

#[test]
fn only_the_student_can_submit_or_forget_never_an_agent() {
    assert_eq!(self_only(Some(ME), false).unwrap(), ME.to_vec());
    assert_eq!(self_only(Some(ME), true), Err(SealError::DelegatedCallerNotAllowed));
    assert_eq!(self_only(None, false), Err(SealError::NoCallingUser));
}

#[test]
fn standing_is_for_the_calling_student_or_whoever_granted_the_agent() {
    assert_eq!(subject(Some(ME)).unwrap(), ME.to_vec());
    assert_eq!(subject(None), Err(SealError::NoCallingUser));
}

// ---------- keys ----------

#[test]
fn a_batch_range_holds_its_own_entries_and_nothing_else() {
    let q = query(r#"{"group":"vu-aiml","metric":"cgpa"}"#).unwrap();
    let (start, end) = range(&q.group, q.metric);
    let inside = entry_key("vu-aiml", Metric::Cgpa, ME);
    let other_batch = entry_key("vu-aiml-2", Metric::Cgpa, ME);
    let other_metric = entry_key("vu-aiml", Metric::Stipend, ME);
    let within = |k: &[u8]| k >= start.as_slice() && k < end.as_slice();
    assert!(within(&inside));
    assert!(!within(&other_batch));
    assert!(!within(&other_metric));
}

#[test]
fn stored_values_round_trip() {
    assert_eq!(decode_value(&encode_value(13_000)).unwrap(), 13_000);
    assert_eq!(decode_value(b"not a value"), Err(SealError::CorruptEntry));
}

// ---------- the band ----------

#[test]
fn nothing_is_revealed_until_five_have_joined() {
    assert_eq!(standing(90, &[90, 70, 60, 50]), Standing::Pending { joined: 4, needed: 1 });
    assert_eq!(standing(90, &[90]), Standing::Pending { joined: 1, needed: 4 });
}

#[test]
fn bands_follow_how_many_are_strictly_above_you() {
    let batch: Vec<u32> = (1..=20).collect(); // 20 students, values 1..=20
    assert_eq!(standing(20, &batch), Standing::Ready { joined: 20, band: Band::Top10 }); // 0 above
    assert_eq!(standing(18, &batch), Standing::Ready { joined: 20, band: Band::Top25 }); // 2 above = 10%
    assert_eq!(standing(16, &batch), Standing::Ready { joined: 20, band: Band::Top25 }); // 4 above = 20%
    assert_eq!(standing(15, &batch), Standing::Ready { joined: 20, band: Band::Top50 }); // 5 above = 25%
    assert_eq!(standing(11, &batch), Standing::Ready { joined: 20, band: Band::Top50 }); // 9 above = 45%
    assert_eq!(standing(10, &batch), Standing::Ready { joined: 20, band: Band::Bottom50 }); // 10 above = 50%
    assert_eq!(standing(1, &batch), Standing::Ready { joined: 20, band: Band::Bottom50 });
}

#[test]
fn ties_count_in_your_favour() {
    assert_eq!(standing(50, &[50, 50, 50, 50, 50]), Standing::Ready { joined: 5, band: Band::Top10 });
}

#[test]
fn the_answer_never_contains_a_value() {
    let batch = [91_000, 47_000, 33_000, 25_000, 18_000, 12_000];
    let out = standing_json(&standing(25_000, &batch));
    for v in ["91000", "47000", "33000", "25000", "18000", "12000"] {
        assert!(!out.contains(v), "{v} leaked into {out}");
    }
    assert!(out.contains("\"band\":\"bottom_50\""), "{out}"); // 3 of 6 above = 50%
    assert!(out.contains("\"joined\":6"), "{out}");
}

#[test]
fn log_labels_carry_batch_and_head_count_never_a_value() {
    let all = [91_000, 47_000, 33_000, 25_000, 18_000, 12_000];
    let s = standing(25_000, &all);
    let l = labels("submit", "vu-all", Metric::Stipend, &s);
    assert_eq!(l["seal_op"], "submit");
    assert_eq!(l["group"], "vu-all");
    assert_eq!(l["metric"], "stipend");
    assert_eq!(l["joined"], "6");
    assert_eq!(l["ready"], "true");
    // The node keeps labels as flat strings, and none may carry a value.
    for (_, v) in l.as_object().unwrap() {
        assert!(v.is_string());
        for x in all {
            assert!(!v.as_str().unwrap().contains(&x.to_string()));
        }
    }
}

#[test]
fn log_labels_for_a_pending_batch_say_not_ready() {
    let l = labels("standing", "vu-all", Metric::Cgpa, &standing(84, &[84, 90]));
    assert_eq!(l["joined"], "2");
    assert_eq!(l["ready"], "false");
}
