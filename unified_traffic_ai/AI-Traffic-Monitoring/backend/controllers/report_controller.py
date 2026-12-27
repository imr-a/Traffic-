import csv
import io
from datetime import datetime, timedelta, timezone
from xml.sax.saxutils import escape
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from database.db import db
from database.models import Camera, Report, Violation, ViolationCase


def _parse_violation_date(violation):
    for raw in (getattr(violation, 'date', None), getattr(violation, 'timestamp', None)):
        if not isinstance(raw, str):
            continue
        candidate = raw.strip()[:10]
        if len(candidate) != 10:
            continue
        try:
            return datetime.strptime(candidate, '%Y-%m-%d').date()
        except ValueError:
            continue
    return None


class ReportController:
    @staticmethod
    def generate_report_data(period, date_input):
        if not isinstance(period, str) or not isinstance(date_input, str) or not period.strip() or not date_input.strip():
            return {'error': 'Period and date parameter are required'}, 400

        period = period.strip().lower()
        date_input = date_input.strip()

        if period not in {'daily', 'weekly', 'monthly'}:
            return {'error': 'Period must be daily, weekly, or monthly'}, 400

        try:
            selected_date = datetime.strptime(date_input, '%Y-%m-%d').date()
        except ValueError:
            return {'error': 'dateInput must use YYYY-MM-DD format'}, 400

        # Filter violations from DB
        try:
            violations = Violation.query.all()
            filtered = []

            if period == 'daily':
                start_date = selected_date
                end_date = selected_date
            elif period == 'weekly':
                start_date = selected_date - timedelta(days=selected_date.weekday())
                end_date = start_date + timedelta(days=6)
            else:
                start_date = selected_date.replace(day=1)
                next_month = (start_date.replace(day=28) + timedelta(days=4)).replace(day=1)
                end_date = next_month - timedelta(days=1)

            for v in violations:
                violation_date = _parse_violation_date(v)
                if violation_date is not None and start_date <= violation_date <= end_date:
                    filtered.append(v)

            # Calculate breakdown count by type
            by_type = {}
            for item in filtered:
                by_type[item.type] = by_type.get(item.type, 0) + 1

            high_severity = sum(1 for item in filtered if item.severity in {'High', 'Critical'})
            violation_ids = [item.id for item in filtered]
            cases = ViolationCase.query.filter(ViolationCase.violation_id.in_(violation_ids)).all() if violation_ids else []
            case_statuses = {case.violation_id: case.status for case in cases}
            verified_cases = sum(1 for item in filtered if case_statuses.get(item.id) == 'Verified')
            pending_cases = sum(1 for item in filtered if case_statuses.get(item.id, 'New') in {'New', 'Under review'})
            closed_cases = sum(1 for item in filtered if case_statuses.get(item.id) == 'Closed')

            cameras = Camera.query.all()
            online_cameras = [camera for camera in cameras if str(camera.status).lower() == 'online']
            offline_cameras = [camera for camera in cameras if str(camera.status).lower() != 'online']
            camera_health = {
                'total': len(cameras),
                'online': len(online_cameras),
                'offline': len(offline_cameras),
                'availability': round((len(online_cameras) / len(cameras)) * 100) if cameras else 0,
                'attention': [
                    {'name': camera.name, 'location': camera.location, 'reason': camera.offline_reason or 'Feed is offline'}
                    for camera in offline_cameras
                ],
            }

            # Log report generation to database
            new_report = Report(
                generated_at=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
                period=period,
                date_input=date_input,
                total_violations=len(filtered),
                high_severity=high_severity
            )
            db.session.add(new_report)
            db.session.commit()

            return {
                'report': new_report.to_dict(),
                'summary': {
                    'total': len(filtered),
                    'byType': by_type,
                    'highSeverity': high_severity,
                    'verifiedCases': verified_cases,
                    'pendingCases': pending_cases,
                    'closedCases': closed_cases,
                    'cameraHealth': camera_health,
                },
                'items': [item.to_dict() for item in filtered]
            }, 200

        except Exception as e:
            db.session.rollback()
            return {'error': f'Failed to generate report: {e}'}, 500

    @staticmethod
    def get_csv_bytes(violations_list, summary=None):
        output = io.StringIO()
        writer = csv.writer(output)

        summary = summary if isinstance(summary, dict) else {}
        camera_health = summary.get('cameraHealth') if isinstance(summary.get('cameraHealth'), dict) else {}
        writer.writerow(['Report summary', 'Value'])
        writer.writerow(['Total incidents', summary.get('total', 0)])
        writer.writerow(['Verified cases', summary.get('verifiedCases', 0)])
        writer.writerow(['Pending cases', summary.get('pendingCases', 0)])
        writer.writerow(['Camera availability', f"{camera_health.get('availability', 0)}%"])
        writer.writerow(['Cameras online', camera_health.get('online', 0)])
        writer.writerow(['Cameras offline', camera_health.get('offline', 0)])
        writer.writerow([])

        # header
        writer.writerow(['ID', 'Timestamp', 'Vehicle', 'Type', 'Location', 'Speed', 'Severity'])

        if isinstance(violations_list, (list, tuple)):
            for v in violations_list:
                if not isinstance(v, dict):
                    continue
                writer.writerow([
                    v.get('id') if v.get('id') is not None else '',
                    v.get('timestamp') or '',
                    v.get('vehicle') or '',
                    v.get('type') or '',
                    v.get('location') or '',
                    v.get('speed') or '',
                    v.get('severity') or '',
                ])

        output.seek(0)
        return output.getvalue().encode('utf-8')

    @staticmethod
    def get_pdf_bytes(report_data):
        report_data = report_data if isinstance(report_data, dict) else {}
        report_meta = report_data.get('report') or {}
        summary = report_data.get('summary') or {}
        items = report_data.get('items') or []

        output = io.BytesIO()
        document = SimpleDocTemplate(output, pagesize=A4, rightMargin=15 * mm, leftMargin=15 * mm)
        styles = getSampleStyleSheet()
        cell_style = styles['BodyText']
        cell_style.fontSize = 8
        cell_style.leading = 10

        period_text = escape(str(report_meta.get('period') or ''))
        date_text = escape(str(report_meta.get('dateInput') or ''))
        story = [
            Paragraph('Traffic Enforcement Report', styles['Title']),
            Paragraph(f"Period: {period_text} | Date: {date_text}", styles['Normal']),
            Spacer(1, 8),
        ]
        story.append(Table([
            ['Total Incidents', 'High Severity', 'Verified Cases', 'Pending Cases'],
            [str(summary.get('total', 0)), str(summary.get('highSeverity', 0)), str(summary.get('verifiedCases', 0)), str(summary.get('pendingCases', 0))],
        ], style=TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#e2e8f0')),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
            ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ('PADDING', (0, 0), (-1, -1), 8),
        ])))
        story.append(Spacer(1, 12))

        camera_health = summary.get('cameraHealth') if isinstance(summary.get('cameraHealth'), dict) else {}
        story.append(Paragraph('Camera Health Summary', styles['Heading3']))
        story.append(Table([
            ['Configured', 'Online', 'Offline', 'Availability'],
            [str(camera_health.get('total', 0)), str(camera_health.get('online', 0)), str(camera_health.get('offline', 0)), f"{camera_health.get('availability', 0)}%"],
        ], style=TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#e2e8f0')),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
            ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ('PADDING', (0, 0), (-1, -1), 8),
        ])))
        story.append(Spacer(1, 12))

        rows = [['Timestamp', 'Vehicle', 'Type', 'Location', 'Severity']]
        for v in items:
            if not isinstance(v, dict):
                continue
            rows.append([
                Paragraph(escape(str(v.get('timestamp') or '')), cell_style),
                Paragraph(escape(str(v.get('vehicle') or '')), cell_style),
                Paragraph(escape(str(v.get('type') or '')), cell_style),
                Paragraph(escape(str(v.get('location') or '')), cell_style),
                Paragraph(escape(str(v.get('severity') or '')), cell_style),
            ])

        story.append(Table(
            rows,
            colWidths=[34 * mm, 32 * mm, 36 * mm, 56 * mm, 22 * mm],
            repeatRows=1,
            style=TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#e2e8f0')),
                ('GRID', (0, 0), (-1, -1), 0.4, colors.grey),
                ('FONTSIZE', (0, 0), (-1, 0), 8),
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ]),
        ))
        document.build(story)
        return output.getvalue()
