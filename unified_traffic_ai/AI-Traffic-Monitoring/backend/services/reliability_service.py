"""A. Reliability Engine: multi-frame verification, temperature scaling calibration, and false-positive suppression."""
from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any


def _logit(p: float) -> float:
    clamped = min(0.9999, max(0.0001, float(p)))
    return math.log(clamped / (1.0 - clamped))


def _sigmoid(x: float) -> float:
    x = max(-20.0, min(20.0, x))
    return 1.0 / (1.0 + math.exp(-x))


def calibrate_confidence(raw_conf: float, temperature: float = 1.15) -> float:
    """Apply real temperature-scaling confidence calibration: sigmoid(logit(p) / T)."""
    t = max(0.25, min(5.0, float(temperature)))
    return round(_sigmoid(_logit(raw_conf) / t), 4)


def _extract_vote_count(audit_details: list[str]) -> int:
    """Extract real multi-frame read/vote count from ViolationAudit entries when present."""
    best = 1
    for text in audit_details:
        if not text:
            continue
        match = re.search(r'(\d+)\s*(?:read\(s\)|matching reads|votes?|frames?)', text, flags=re.IGNORECASE)
        if match:
            best = max(best, int(match.group(1)))
    return best


def evaluate_reliability(
    violations: list[Any],
    audits_by_violation: dict[int, list[str]],
    min_confidence: float = 0.35,
    min_votes: int = 1,
    temperature: float = 1.15,
) -> dict[str, Any]:
    """Evaluate real detection records through calibration and false-positive suppression gates."""
    min_confidence = min(0.95, max(0.05, float(min_confidence)))
    min_votes = max(1, min(10, int(min_votes)))
    temperature = max(0.25, min(5.0, float(temperature)))

    total = len(violations)
    kept = []
    suppressed = []
    raw_confs = []
    cal_confs = []
    by_type_raw: Counter[str] = Counter()
    by_type_suppressed: Counter[str] = Counter()
    verified_count = 0

    for v in violations:
        by_type_raw[v.type] += 1
        if getattr(v, 'plate_verified', False):
            verified_count += 1

        raw_c = v.plate_confidence
        has_conf = isinstance(raw_c, (int, float)) and not math.isnan(raw_c)
        raw_val = float(raw_c) if has_conf else None
        cal_val = calibrate_confidence(raw_val, temperature) if raw_val is not None else None
        votes = _extract_vote_count(audits_by_violation.get(v.id, []))

        if raw_val is not None:
            raw_confs.append(raw_val)
            cal_confs.append(cal_val)

        reasons = []
        if cal_val is not None and cal_val < min_confidence:
            reasons.append(f'calibrated conf {round(cal_val * 100)}% < {round(min_confidence * 100)}%')
        if votes < min_votes:
            reasons.append(f'{votes} frame vote(s) < {min_votes}')

        entry = {
            'id': v.id,
            'type': v.type,
            'vehicle': v.license_plate or v.vehicle,
            'location': v.location,
            'rawConfidence': round(raw_val, 3) if raw_val is not None else None,
            'calibratedConfidence': round(cal_val, 3) if cal_val is not None else None,
            'frameVotes': votes,
            'verified': bool(getattr(v, 'plate_verified', False)),
            'status': 'Suppressed' if reasons else 'Accepted',
            'reason': '; '.join(reasons) if reasons else 'Passed reliability gates',
        }
        if reasons:
            suppressed.append(entry)
            by_type_suppressed[v.type] += 1
        else:
            kept.append(entry)

    # Confidence histogram (0-20, 20-40, 40-60, 60-80, 80-100%)
    bins = [
        ('0–20%', 0.0, 0.2),
        ('20–40%', 0.2, 0.4),
        ('40–60%', 0.4, 0.6),
        ('60–80%', 0.6, 0.8),
        ('80–100%', 0.8, 1.01),
    ]
    calibration_curve = []
    for label, lo, hi in bins:
        bucket_raw = [c for c in raw_confs if lo <= c < hi]
        bucket_cal = [c for c in cal_confs if lo <= c < hi]
        calibration_curve.append({
            'bucket': label,
            'rawCount': len(bucket_raw),
            'calibratedCount': len(bucket_cal),
        })

    avg_raw = round((sum(raw_confs) / len(raw_confs)) * 100.0, 1) if raw_confs else 0.0
    avg_cal = round((sum(cal_confs) / len(cal_confs)) * 100.0, 1) if cal_confs else 0.0
    suppression_rate = round((len(suppressed) / total) * 100.0, 1) if total > 0 else 0.0

    # Expected Calibration Error proxy over verified plates (if any are operator-verified)
    verified_confs = [
        calibrate_confidence(float(v.plate_confidence), temperature)
        for v in violations
        if getattr(v, 'plate_verified', False) and isinstance(v.plate_confidence, (int, float))
    ]
    type_breakdown = [
        {
            'type': t,
            'total': cnt,
            'suppressed': int(by_type_suppressed.get(t, 0)),
            'kept': cnt - int(by_type_suppressed.get(t, 0)),
        }
        for t, cnt in by_type_raw.most_common()
    ]

    return {
        'config': {
            'minConfidence': min_confidence,
            'minVotes': min_votes,
            'temperature': temperature,
        },
        'summary': {
            'totalEvaluated': total,
            'acceptedCount': len(kept),
            'suppressedCount': len(suppressed),
            'suppressionRatePct': suppression_rate,
            'avgRawConfidencePct': avg_raw,
            'avgCalibratedConfidencePct': avg_cal,
            'operatorVerifiedCount': verified_count,
            'scoredRecordsCount': len(raw_confs),
            'meanVerifiedConfidencePct': round((sum(verified_confs) / len(verified_confs)) * 100.0, 1) if verified_confs else None,
        },
        'calibrationCurve': calibration_curve,
        'typeBreakdown': type_breakdown,
        'records': (suppressed + kept)[:60],
    }
