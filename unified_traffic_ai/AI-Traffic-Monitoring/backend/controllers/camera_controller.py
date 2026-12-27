from datetime import datetime
import ipaddress
import socket
from urllib.parse import urlparse
from database.db import db
from database.models import Camera, Detection, Video

VALID_CAMERA_STATUSES = {'online', 'offline'}


def _diagnostic_target(value):
    """Allow active checks only against local/private camera networks."""
    raw = _clean_text(value)
    parsed = urlparse(raw if '://' in raw else f'//{raw}', scheme='rtsp')
    host = parsed.hostname
    port = parsed.port or (554 if parsed.scheme in {'rtsp', 'rtsps'} else 80)
    if not host:
        return None, None, 'Camera stream address is not valid'
    try:
        address = ipaddress.ip_address(socket.gethostbyname(host))
        if not (address.is_private or address.is_loopback):
            return None, None, 'Health checks are limited to private camera networks'
    except (ValueError, socket.gaierror):
        return None, None, 'Camera host could not be resolved on the local network'
    return host, port, None


def _clean_text(value):
    if not isinstance(value, str):
        return ''
    return value.strip()


class CameraController:
    @staticmethod
    def get_all_cameras():
        try:
            cameras = Camera.query.all()
            return [c.to_dict() for c in cameras], 200
        except Exception as e:
            return {'error': f'Failed to retrieve cameras: {e}'}, 500

    @staticmethod
    def add_camera(name, location, ip, resolution='1920x1080'):
        clean_name = _clean_text(name)
        clean_location = _clean_text(location)
        clean_ip = _clean_text(ip)
        if not clean_name or not clean_location or not clean_ip:
            return {'error': 'Camera name, location, and IP/stream URL are required'}, 400

        clean_resolution = _clean_text(resolution) or '1920x1080'

        try:
            new_camera = Camera(
                name=clean_name,
                location=clean_location,
                ip=clean_ip,
                resolution=clean_resolution,
                status='online',
                last_seen='just now', last_heartbeat=datetime.utcnow().isoformat(), uptime_seconds=0
            )
            db.session.add(new_camera)
            db.session.commit()
            return {
                'message': 'Camera registered successfully',
                'camera': new_camera.to_dict()
            }, 201
        except Exception as e:
            db.session.rollback()
            return {'error': f'Failed to add camera: {e}'}, 500

    @staticmethod
    def toggle_camera_status(camera_id):
        try:
            camera = db.session.get(Camera, camera_id)
            if not camera:
                return {'error': 'Camera feed not found'}, 404

            camera.status = 'offline' if camera.status == 'online' else 'online'
            camera.last_seen = 'just now' if camera.status == 'online' else 'disconnected'
            camera.last_heartbeat = datetime.utcnow().isoformat() if camera.status == 'online' else camera.last_heartbeat
            camera.offline_reason = None if camera.status == 'online' else 'Manually stopped by an operator'
            db.session.commit()
            return {
                'message': f"Camera toggled to {camera.status}",
                'camera': camera.to_dict()
            }, 200
        except Exception as e:
            db.session.rollback()
            return {'error': f'Failed to toggle status: {e}'}, 500

    @staticmethod
    def update_camera(camera_id, name, location, ip, resolution, status):
        try:
            camera = db.session.get(Camera, camera_id)
            if not camera:
                return {'error': 'Camera feed not found'}, 404

            if name is not None:
                clean_name = _clean_text(name)
                if not clean_name:
                    return {'error': 'Camera name cannot be empty'}, 400
                camera.name = clean_name
            if location is not None:
                clean_location = _clean_text(location)
                if not clean_location:
                    return {'error': 'Camera location cannot be empty'}, 400
                camera.location = clean_location
            if ip is not None:
                clean_ip = _clean_text(ip)
                if not clean_ip:
                    return {'error': 'Camera IP/stream URL cannot be empty'}, 400
                camera.ip = clean_ip
            if resolution is not None:
                clean_resolution = _clean_text(resolution)
                if not clean_resolution:
                    return {'error': 'Camera resolution cannot be empty'}, 400
                camera.resolution = clean_resolution
            if status is not None:
                if status not in VALID_CAMERA_STATUSES:
                    return {'error': 'Camera status must be online or offline'}, 400
                camera.status = status
                camera.last_seen = 'just now' if status == 'online' else 'disconnected'
                camera.last_heartbeat = datetime.utcnow().isoformat() if status == 'online' else camera.last_heartbeat
                camera.offline_reason = None if status == 'online' else 'Set offline by an operator'

            db.session.commit()
            return {'message': 'Camera updated successfully', 'camera': camera.to_dict()}, 200
        except Exception as e:
            db.session.rollback()
            return {'error': f'Failed to update camera: {e}'}, 500

    @staticmethod
    def delete_camera(camera_id):
        try:
            camera = db.session.get(Camera, camera_id)
            if not camera:
                return {'error': 'Camera feed not found'}, 404

            Video.query.filter_by(camera_id=camera_id).update({'camera_id': None})
            Detection.query.filter_by(camera_id=camera_id).update({'camera_id': None})
            db.session.delete(camera)
            db.session.commit()
            return {'message': 'Camera removed successfully'}, 200
        except Exception as e:
            db.session.rollback()
            return {'error': f'Failed to delete camera: {e}'}, 500

    @staticmethod
    def diagnose_camera(camera_id):
        camera = db.session.get(Camera, camera_id)
        if not camera:
            return {'error': 'Camera feed not found'}, 404
        host, port, error = _diagnostic_target(camera.ip)
        checked_at = datetime.utcnow().isoformat()
        reachable = False
        latency_ms = None
        if not error:
            started = datetime.utcnow()
            try:
                with socket.create_connection((host, port), timeout=2.5):
                    reachable = True
                    latency_ms = round((datetime.utcnow() - started).total_seconds() * 1000)
            except OSError:
                error = f'No TCP response from {host}:{port}'
        camera.last_heartbeat = checked_at
        if reachable:
            camera.status, camera.last_seen, camera.offline_reason = 'online', 'just now', None
            camera.uptime_seconds = (camera.uptime_seconds or 0) + 1
        else:
            camera.status, camera.last_seen, camera.offline_reason = 'offline', 'diagnostic failed', error
        try:
            db.session.commit()
            return {'camera': camera.to_dict(), 'diagnostic': {'checkedAt': checked_at, 'reachable': reachable, 'latencyMs': latency_ms, 'target': f'{host}:{port}' if host else None, 'message': 'Stream endpoint responded' if reachable else error}}, 200
        except Exception:
            db.session.rollback()
            return {'error': 'Unable to store camera diagnostic result'}, 500
