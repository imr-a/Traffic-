from flask import Blueprint, request, jsonify, Response
from controllers.report_controller import ReportController
from auth import token_required

reports_bp = Blueprint('reports', __name__)

@reports_bp.route('/generate', methods=['POST'])
@token_required({'Admin', 'Operator', 'Viewer'})
def generate_report():
    data = request.get_json() or {}
    period = data.get('period')
    date_input = data.get('dateInput')
    
    response, status_code = ReportController.generate_report_data(period, date_input)
    return jsonify(response), status_code

@reports_bp.route('/export-csv', methods=['POST'])
@token_required({'Admin', 'Operator', 'Viewer'})
def export_csv():
    data = request.get_json() or {}
    items = data.get('items', [])
    summary = data.get('summary', {})
    
    csv_bytes = ReportController.get_csv_bytes(items, summary)
    
    return Response(
        csv_bytes,
        mimetype="text/csv",
        headers={"Content-disposition": "attachment; filename=traffic_violations_export.csv"}
    )


@reports_bp.route('/export-pdf', methods=['POST'])
@token_required({'Admin', 'Operator', 'Viewer'})
def export_pdf():
    data = request.get_json() or {}
    period = data.get('period')
    date_input = data.get('dateInput')
    report_data, status_code = ReportController.generate_report_data(period, date_input)
    if status_code != 200:
        return jsonify(report_data), status_code
    return Response(
        ReportController.get_pdf_bytes(report_data),
        mimetype='application/pdf',
        headers={'Content-Disposition': f'attachment; filename=traffic_report_{period}_{date_input}.pdf'},
    )
