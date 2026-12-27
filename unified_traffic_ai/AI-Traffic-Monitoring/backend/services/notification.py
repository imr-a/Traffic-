import time
from database.db import db
from database.models import Notification

class NotificationService:
    @staticmethod
    def send_alert(alert_type, title, message, severity='High', icon='🔔'):
        """
        Creates and logs a notification.
        """
        # Format current time
        current_time = datetime_str = time.strftime("%I:%M %p")
        
        try:
            notification = Notification(
                type=alert_type,
                title=title,
                message=message,
                time=current_time,
                severity=severity,
                unread=True,
                icon=icon
            )
            db.session.add(notification)
            db.session.commit()
            print(f"Logged Alert to db: {title} - {message}")
            return notification
        except Exception as e:
            print(f"Failed to log notification alert: {e}")
            return None
            
    @staticmethod
    def dispatch_email(email_to, subject, body):
        print(f"Sending SMTP email notification alert to {email_to}...")
        return True

    @staticmethod
    def dispatch_sms(phone_to, message):
        print(f"Sending SMS notification alert to {phone_to}...")
        return True
