//! Deterministic helpers shared by the factory generators. They match the original TypeScript bit for bit
//! (mulberry32 PRNG and FNV-1a over UTF-16 code units), so the generated factory data is identical.

/// Mulberry32, the same sequence as `seeded(seed)` in the factory overview's former `src/lib/random.ts`.
pub struct Rng {
    a: u32,
}

impl Rng {
    pub fn new(seed: u32) -> Self {
        Self { a: seed }
    }

    /// A float in [0, 1). Named like the TypeScript original rather than as an `Iterator`.
    #[allow(clippy::should_implement_trait)]
    pub fn next(&mut self) -> f64 {
        self.a = self.a.wrapping_add(0x6d2b_79f5);
        let mut t = self.a;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        f64::from(t ^ (t >> 14)) / 4_294_967_296.0
    }

    /// An integer in [min, max], both inclusive (JS: `Math.floor(next() * (max - min + 1)) + min`).
    pub fn int(&mut self, min: i64, max: i64) -> i64 {
        (self.next() * (max - min + 1) as f64).floor() as i64 + min
    }

    pub fn range(&mut self, min: f64, max: f64) -> f64 {
        min + self.next() * (max - min)
    }

    pub fn pick<'a, T>(&mut self, list: &'a [T]) -> &'a T {
        &list[(self.next() * list.len() as f64).floor() as usize]
    }

    pub fn chance(&mut self, p: f64) -> bool {
        self.next() < p
    }
}

/// FNV-1a over UTF-16 code units, like `hashOf(text)` in the former `a-runExtras.ts`.
pub fn hash_of(text: &str) -> u32 {
    let mut h: u32 = 2_166_136_261;
    for unit in text.encode_utf16() {
        h ^= u32::from(unit);
        h = h.wrapping_mul(16_777_619);
    }
    h
}

/// Factory clock start: 1 November 2026 12:00 UTC, in milliseconds (JS `Date.UTC(2026, 10, 1, 12)`).
pub const CLOCK_START_MS: i64 = 1_793_534_400_000;

/// ISO string exactly like JS `new Date(ms).toISOString()` (always milliseconds and `Z`).
pub fn iso(ms: i64) -> String {
    chrono::DateTime::from_timestamp_millis(ms)
        .expect("valid timestamp")
        .format("%Y-%m-%dT%H:%M:%S%.3fZ")
        .to_string()
}

/// Milliseconds since the epoch for an ISO string, like JS `Date.parse`.
pub fn parse(iso: &str) -> i64 {
    chrono::DateTime::parse_from_rfc3339(iso)
        .expect("valid ISO date")
        .timestamp_millis()
}

/// JS number rounding to `digits` decimals as done with `Math.round(x * 10^d) / 10^d`.
pub fn round_to(x: f64, digits: i32) -> f64 {
    let f = 10f64.powi(digits);
    js_round(x * f) / f
}

/// JS `Math.round`: halves round towards +∞ (Rust's `round` rounds them away from zero).
pub fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_typescript_sequence() {
        // Values printed by the original TypeScript `seeded(42)` and `hashOf`.
        let mut r = Rng::new(42);
        let first: Vec<f64> = (0..3).map(|_| r.next()).collect();
        assert_eq!(
            first,
            [0.6011037519201636, 0.44829055899754167, 0.8524657934904099]
        );
        assert_eq!(hash_of("run_00001K63Z"), 450_486_138);
        assert_eq!(iso(CLOCK_START_MS), "2026-11-01T12:00:00.000Z");
        assert_eq!(parse("2026-11-01T12:00:00Z"), CLOCK_START_MS);
    }
}
