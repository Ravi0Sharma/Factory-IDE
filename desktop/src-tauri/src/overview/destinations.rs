//! Content for the pages that external links land on, formerly in `factory-overview/src/data/b-destinations.ts`
//! (dataset key `b-destinations`). `changedFiles` is keyed by pull request number and `prSummaries` by
//! `"<run_id>#<number>"`, for every run that carries a pull request. Resolving a destination id stays in the factory overview.
use super::rng::{Rng, js_round};
use super::runs::{self, PullRequest, Run, strip_review_prefix};
use serde_json::{Map, Value, json};

fn file_pool(repo: &str) -> &'static [&'static str] {
    match repo {
        "payments-api" => &[
            "internal/charges/retry.go",
            "internal/charges/idempotency.go",
            "internal/webhooks/handler.go",
            "internal/refunds/limiter.go",
            "docs/api/rounding.md",
            "internal/charges/retry_test.go",
            "cmd/server/main.go",
        ],
        "mobile-app" => &[
            "android/app/src/main/java/com/agentide/cart/CartViewModel.kt",
            "android/app/src/main/java/com/agentide/address/AddressForm.kt",
            "ios/AgentIde/Push/PushPrompt.swift",
            "ios/AgentIde/Checkout/AddressView.swift",
            "android/app/src/test/java/com/agentide/cart/CartRotationTest.kt",
        ],
        _ => &[
            "src/checkout/CheckoutSummary.tsx",
            "src/checkout/coupon.ts",
            "src/lib/logger.ts",
            "src/api/search.ts",
            "src/i18n/pl.json",
            "src/components/Header.tsx",
            "src/product/ProductImage.tsx",
            "tests/checkout.spec.ts",
            "src/cart/useCart.ts",
        ],
    }
}

/// `list.sort(() => rnd.next() - 0.5)` exactly as V8 (Node 26) runs it. Arrays shorter than 8 get a plain binary
/// insertion sort. Longer ones (up to 63) go through TimSort as a single run: count (and, if descending, reverse)
/// the leading run, then binary-insert the rest. Checked against Node for every length from 2 to 30.
fn v8_random_sort<T: Copy>(list: &mut [T], rnd: &mut Rng) {
    let n = list.len();
    if n < 2 {
        return;
    }
    debug_assert!(n < 64, "longer arrays need TimSort's merges");
    let mut less = || rnd.next() - 0.5 < 0.0;
    let mut run = 1;
    if n >= 8 {
        run = 2;
        let descending = less();
        while run < n {
            let lt = less();
            if descending == lt {
                run += 1;
            } else {
                break;
            }
        }
        if descending {
            list[..run].reverse();
        }
    }
    for start in run..n {
        let pivot = list[start];
        let (mut left, mut right) = (0, start);
        while left < right {
            let mid = left + ((right - left) >> 1);
            if less() {
                right = mid;
            } else {
                left = mid + 1;
            }
        }
        list.copy_within(left..start, left + 1);
        list[left] = pivot;
    }
}

fn changed_files(pr: &PullRequest) -> Value {
    let mut rnd = Rng::new(u32::try_from(pr.number).expect("positive PR number"));
    let mut pool = file_pool(pr.repo.strip_prefix("agentide/").unwrap_or(&pr.repo)).to_vec();
    let count = 2 + rnd.int(0, 2) as usize;
    v8_random_sort(&mut pool, &mut rnd);
    let picked = &pool[..count.min(pool.len())];
    let (mut add_left, mut del_left) = (pr.additions, pr.deletions);
    let files: Vec<Value> = picked
        .iter()
        .enumerate()
        .map(|(i, path)| {
            let last = i == picked.len() - 1;
            let a = if last {
                add_left
            } else {
                js_round(add_left as f64 * rnd.range(0.3, 0.6)) as i64
            };
            let d = if last {
                del_left
            } else {
                js_round(del_left as f64 * rnd.range(0.2, 0.6)) as i64
            };
            add_left -= a;
            del_left -= d;
            json!({ "path": path, "additions": a, "deletions": d })
        })
        .collect();
    Value::Array(files)
}

fn pr_summary(run: &Run, pr: &PullRequest) -> String {
    let verb = match pr.status.as_str() {
        "merged" => "This change was merged",
        "closed" => "This change was closed without merging",
        "draft" => "This draft is still being worked on",
        _ => "This change is waiting for review",
    };
    format!(
        "{}. {verb}. The factory wrote it in {}, ran the affected tests and attached the results to the run log.",
        strip_review_prefix(&run.title, "Review: "),
        pr.repo
    )
}

pub fn data() -> Value {
    let mut files = Map::new();
    let mut summaries = Map::new();
    for run in runs::all() {
        for pr in &run.artifacts.prs {
            files
                .entry(pr.number.to_string())
                .or_insert_with(|| changed_files(pr));
            summaries.insert(
                format!("{}#{}", run.run_id, pr.number),
                pr_summary(run, pr).into(),
            );
        }
    }
    json!({ "changedFiles": files, "prSummaries": summaries })
}
