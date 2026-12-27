"""B. Traffic Forecasting: real historical aggregation, time-series prediction, and congestion alerts."""
from __future__ import annotations

import math
import re
from collections import Counter
from datetime import datetime, timedelta
from typing import Any


def _extract_hour(timestamp_text: str | None) -> int | None:
    if not timestamp_text:
        return None
    match = re.search(r'(\d{1,2}):(\d{2})', str(timestamp_text))
    if not match:
        return None
    hour = int(match.group(1))
    return hour if 0 <= hour <= 23 else None


def _parse_dt(timestamp_text: str | None, date_text: str | None) -> datetime | None:
    for candidate in (timestamp_text, date_text):
        if not candidate:
            continue
        text = str(candidate).strip()
        for fmt in ('%Y-%m-%d %H:%M:%S', '%Y-%m-%dT%H:%M:%S', '%Y-%m-%d'):
            try:
                return datetime.strptime(text[:len(fmt)], fmt)
            except ValueError:
                continue
    return None


def _congestion_level(predicted_load: float, scale_ref: float) -> str:
    ratio = predicted_load / max(1.0, scale_ref)
    if ratio >= 0.85 or predicted_load >= 15:
        return 'CRITICAL'
    if ratio >= 0.60 or predicted_load >= 9:
        return 'HIGH'
    if ratio >= 0.30 or predicted_load >= 4:
        return 'MODERATE'
    return 'LOW'


def build_traffic_forecast(violations: list[Any], horizon_hours: int = 8) -> dict[str, Any]:
    """Build real historical hourly profile + seasonal weighted moving-average forecast."""
    horizon_hours = max(4, min(24, int(horizon_hours)))
    hourly_counts: Counter[int] = Counter()
    weekday_counts: Counter[int] = Counter()
    location_counts: Counter[str] = Counter()
    daily_counts: Counter[str] = Counter()

    for v in violations:
        hour = _extract_hour(v.timestamp)
        if hour is not None:
            hourly_counts[hour] += 1
        dt = _parse_dt(v.timestamp, v.date)
        if dt is not None:
            weekday_counts[dt.weekday()] += 1
            daily_counts[dt.strftime('%Y-%m-%d')] += 1
        if v.location:
            location_counts[v.location] += 1

    total_events = len(violations)
    active_days = max(1, len(daily_counts))
    hourly_profile = [
        {
            'hour': h,
            'label': f'{h:02d}:00',
            'totalEvents': int(hourly_counts.get(h, 0)),
            'avgPerDay': round(hourly_counts.get(h, 0) / float(active_days), 2),
        }
        for h in range(24)
    ]

    # Simple linear trend slope across recent daily counts (events/day)
    sorted_days = sorted(daily_counts.items())
    trend_slope = 0.0
    if len(sorted_days) >= 2:
        ys = [float(c) for _, c in sorted_days[-14:]]
        n = len(ys)
        xs = list(range(n))
        mx = sum(xs) / n
        my = sum(ys) / n
        denom = sum((x - mx) ** 2 for x in xs)
        if denom > 0:
            trend_slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / denom

    trend_label = 'rising' if trend_slope > 0.3 else 'falling' if trend_slope < -0.3 else 'steady'

    now = datetime.now()
    current_hour = now.hour
    peak_historical = max((p['avgPerDay'] for p in hourly_profile), default=0.0)
    overall_mean = (sum(p['avgPerDay'] for p in hourly_profile) / 24.0) if total_events > 0 else 0.0
    # Compute historical spread for honest confidence intervals
    variance = sum((p['avgPerDay'] - overall_mean) ** 2 for p in hourly_profile) / 24.0 if total_events > 0 else 0.0
    std_dev = math.sqrt(variance)

    # Seasonal weighted moving average combining target hour-of-day + adjacent hours + daily trend
    forecast = []
    alerts = []
    for step in range(1, horizon_hours + 1):
        target_dt = now + timedelta(hours=step)
        h = target_dt.hour
        prev_h = (h - 1) % 24
        next_h = (h + 1) % 24

        seasonal = (
            0.55 * hourly_profile[h]['avgPerDay']
            + 0.25 * hourly_profile[prev_h]['avgPerDay']
            + 0.20 * hourly_profile[next_h]['avgPerDay']
        )
        # Small trend adjustment damped smoothly over horizon
        trend_adj = (trend_slope / 24.0) * min(step, 6)
        predicted = max(0.0, round(seasonal + trend_adj, 2))
        margin = round(max(0.5, std_dev * (0.4 + 0.06 * step)), 2) if total_events > 0 else 0.0
        level = _congestion_level(predicted, max(peak_historical, 5.0))

        forecast_item = {
            'stepHours': step,
            'hour': h,
            'label': target_dt.strftime('%H:00'),
            'dateLabel': target_dt.strftime('%b %d'),
            'predictedLoad': predicted,
            'lowerBound': max(0.0, round(predicted - margin, 2)),
            'upperBound': round(predicted + margin, 2),
            'congestionLevel': level,
            'historicalAvg': hourly_profile[h]['avgPerDay'],
        }
        forecast.append(forecast_item)

        if level in ('CRITICAL', 'HIGH'):
            alerts.append({
                'label': forecast_item['label'],
                'level': level,
                'predictedLoad': predicted,
                'message': f"Elevated traffic load expected around {forecast_item['label']} ({predicted:.1f} events/hr projected).",
            })

    # If no high-threshold alerts triggered but peak exists, report top upcoming window transparently
    peak_forecast = max(forecast, key=lambda item: item['predictedLoad']) if forecast else None
    top_hotspot = location_counts.most_common(1)[0] if location_counts else ('No data yet', 0)

    day_names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    weekday_profile = [
        {'day': day_names[i], 'count': int(weekday_counts.get(i, 0))}
        for i in range(7)
    ]

    return {
        'summary': {
            'totalHistoricalEvents': total_events,
            'activeDays': active_days,
            'currentHour': f'{current_hour:02d}:00',
            'trend': trend_label,
            'trendSlopePerDay': round(trend_slope, 2),
            'peakForecastHour': peak_forecast['label'] if peak_forecast else 'N/A',
            'peakForecastLoad': peak_forecast['predictedLoad'] if peak_forecast else 0.0,
            'topHotspotLocation': top_hotspot[0],
            'topHotspotCount': int(top_hotspot[1]),
            'alertCount': len(alerts),
            'modelMethod': 'Seasonal Weighted Moving Average + Linear Daily Trend',
        },
        'hourlyProfile': hourly_profile,
        'weekdayProfile': weekday_profile,
        'forecast': forecast,
        'alerts': alerts,
    }
