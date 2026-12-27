import os
from uuid import uuid4
from flask import Blueprint, request, jsonify
from werkzeug.utils import secure_filename
from config import Config
from auth import token_required

upload_bp = Blueprint('upload', __name__)

ALLOWED_EXTENSIONS = {'mp4', 'avi', 'mov', 'mkv', 'jpg', 'jpeg', 'png'}
ALLOWED_MIME_TYPES = {
    'mp4': {'video/mp4'},
    'avi': {'video/x-msvideo', 'video/avi'},
    'mov': {'video/quicktime'},
    'mkv': {'video/x-matroska', 'application/octet-stream'},
    'jpg': {'image/jpeg'},
    'jpeg': {'image/jpeg'},
    'png': {'image/png'},
}

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS


def valid_upload(file):
    if not file or not file.filename or not allowed_file(file.filename):
        return False
    extension = file.filename.rsplit('.', 1)[1].lower()
    content_type = (file.content_type or '').lower()
    return content_type in ALLOWED_MIME_TYPES[extension]

@upload_bp.route('', methods=['POST'])
@upload_bp.route('/', methods=['POST'])
@token_required({'Admin', 'Operator'})
def upload_file():
    if 'file' not in request.files:
        return jsonify({'error': 'No file part in multipart data'}), 400
        
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No selected file'}), 400
        
    if file and valid_upload(file):
        filename = secure_filename(file.filename)
        if not filename:
            return jsonify({'error': 'Invalid filename'}), 400
        # Use a random prefix so concurrent uploads cannot overwrite one another.
        filename = f"{uuid4().hex}_{filename}"
        
        save_path = os.path.join(Config.UPLOAD_FOLDER, filename)
        upload_root = os.path.realpath(Config.UPLOAD_FOLDER)
        if os.path.commonpath([upload_root, os.path.realpath(save_path)]) != upload_root:
            return jsonify({'error': 'Invalid upload path'}), 400
        file.save(save_path)
        
        return jsonify({
            'message': 'File uploaded successfully',
            'filename': filename,
            'filePath': save_path,
            'url': f"/uploads/{filename}"
        }), 201
        
    return jsonify({'error': 'File extension or MIME type is not allowed'}), 400
