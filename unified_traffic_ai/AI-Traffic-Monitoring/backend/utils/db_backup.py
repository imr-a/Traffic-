import os
import shutil
import time

def backup_sqlite_database():
    source_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), '../instance'))
    source_db = os.path.join(source_dir, 'traffic_monitoring.db')
    
    if not os.path.exists(source_db):
        print(f"Error: Database file not found at {source_db}")
        return False

    # Create backup with timestamp prefix
    timestamp = time.strftime("%Y%m%d_%H%M%S")
    backup_filename = f"traffic_monitoring_backup_{timestamp}.db"
    backup_db = os.path.join(source_dir, backup_filename)

    try:
        shutil.copy2(source_db, backup_db)
        print(f"✅ Database backup created successfully at: {backup_db}")
        return True
    except Exception as e:
        print(f"❌ Failed to create database backup: {e}")
        return False

if __name__ == '__main__':
    backup_sqlite_database()
