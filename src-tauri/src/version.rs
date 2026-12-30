use std::cmp::Ordering;

/// Version handling for installed apps and catalogue entries.
/// Accepts "1.2.3", "v1.2.3", "1.2", "1.2.3-beta.1" and "1.2.3+build".
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Version {
    parts: Vec<u64>,
    prerelease: bool,
}

pub fn parse(input: &str) -> Option<Version> {
    let text = input.trim();
    let text = text.strip_prefix(['v', 'V']).unwrap_or(text);
    let (core, rest) = match text.find(['-', '+']) {
        Some(i) => (&text[..i], &text[i..]),
        None => (text, ""),
    };
    if core.is_empty() {
        return None;
    }
    let mut parts = Vec::new();
    for piece in core.split('.') {
        if piece.is_empty() || !piece.chars().all(|c| c.is_ascii_digit()) {
            return None;
        }
        parts.push(piece.parse::<u64>().ok()?);
    }
    let prerelease = rest.starts_with('-');
    Some(Version { parts, prerelease })
}

pub fn is_valid(input: &str) -> bool {
    parse(input).is_some()
}

/// Compares two version strings. Unparsable versions compare as equal so a
/// broken catalogue value never causes a false update.
pub fn compare(left: &str, right: &str) -> Ordering {
    let (Some(a), Some(b)) = (parse(left), parse(right)) else {
        return Ordering::Equal;
    };
    let len = a.parts.len().max(b.parts.len());
    for i in 0..len {
        let x = a.parts.get(i).copied().unwrap_or(0);
        let y = b.parts.get(i).copied().unwrap_or(0);
        match x.cmp(&y) {
            Ordering::Equal => continue,
            other => return other,
        }
    }
    // A release version is newer than a pre-release of the same number.
    match (a.prerelease, b.prerelease) {
        (false, true) => Ordering::Greater,
        (true, false) => Ordering::Less,
        _ => Ordering::Equal,
    }
}

/// True when `latest` is strictly newer than `installed`.
pub fn is_newer(latest: &str, installed: &str) -> bool {
    compare(latest, installed) == Ordering::Greater
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_numeric_parts() {
        assert!(is_newer("1.2.0", "1.1.0"));
        assert!(is_newer("1.10.0", "1.9.9"));
        assert!(is_newer("v2.0.0", "1.9.9"));
        assert!(is_newer("1.2", "1.1.9"));
        assert!(!is_newer("1.1.0", "1.1.0"));
        assert!(!is_newer("1.0.9", "1.1.0"));
        assert!(!is_newer("1.2.0-beta.1", "1.2.0"));
        assert!(is_newer("1.2.0", "1.2.0-beta.1"));
    }

    #[test]
    fn rejects_garbage() {
        assert!(!is_valid("banana"));
        assert!(!is_valid(""));
        assert!(!is_valid("1..2"));
        assert!(!is_newer("banana", "1.0.0"));
        assert!(!is_newer("1.0.0", "banana"));
    }
}
