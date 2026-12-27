import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import './Notifications.css';

const filters = [
  ['all', 'All activity'],
  ['unread', 'Unread'],
  ['critical', 'High / Critical'],
  ['plate', 'Plate'],
  ['helmet', 'Helmet'],
  ['speed', 'Speed'],
  ['wrong_way', 'Wrong way'],
  ['red_light', 'Red light'],
  ['ambulance', 'Ambulance'],
  ['triple', 'Triple riding'],
  ['offline', 'Camera health'],
];

const icons = {
  plate: '⬡',
  helmet: '△',
  speed: '↗',
  wrong_way: '↩',
  red_light: '🚦',
  ambulance: '🚑',
  triple: '◉',
  offline: '◌',
  system: '▤',
};

function relativeTime(value) {
  if (!value) return 'Just now';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  const seconds = Math.max(0, Math.round((Date.now() - parsed.getTime()) / 1000));
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} hr ago`;
  return `${Math.floor(seconds / 86400)} day${seconds >= 172800 ? 's' : ''} ago`;
}

export default function Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [settings, setSettings] = useState({ criticalOnlyAlerts: false, notifyEmail: true, notifyInApp: true });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [visibleCount, setVisibleCount] = useState(25);

  const load = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    setError('');
    try {
      const [notificationsResponse, settingsResponse] = await Promise.all([
        api.get('/notifications'),
        api.get('/settings'),
      ]);
      setNotifications(Array.isArray(notificationsResponse.data) ? notificationsResponse.data : []);
      setSettings(settingsResponse.data || {});
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to load the operational alert queue.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const unread = notifications.filter((item) => item.unread).length;
  const critical = notifications.filter((item) => ['critical', 'high'].includes(String(item.severity).toLowerCase())).length;
  const completionPct = notifications.length ? Math.round((1 - unread / notifications.length) * 100) : 100;

  const countsByKey = useMemo(() => {
    const map = { all: notifications.length, unread, critical };
    notifications.forEach((item) => {
      if (item.type) map[item.type] = (map[item.type] || 0) + 1;
    });
    return map;
  }, [notifications, unread, critical]);

  const exportCsv = () => {
    const rows = [
      ['ID', 'Type', 'Title', 'Message', 'Severity', 'Unread', 'Time'],
      ...filtered.map((n) => [n.id, n.type, n.title, n.message, n.severity, n.unread ? 'Yes' : 'No', n.time]),
    ].map((r) => r.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([rows], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'traffic_alerts.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    setVisibleCount(25);
  }, [filter, query]);

  const accentForType = (t) => ({
    red_light: '#F43F5E',
    wrong_way: '#FB923C',
    speed: '#F59E0B',
    plate: '#06D6E8',
    helmet: '#A78BFA',
    triple: '#E879F9',
    ambulance: '#F43F5E',
    offline: '#F59E0B',
    system: '#398BFF',
  }[t] || '#06D6E8');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notifications.filter((item) => {
      const matchesFilter = filter === 'all'
        || (filter === 'unread' && item.unread)
        || (filter === 'critical' && ['critical', 'high'].includes(String(item.severity).toLowerCase()))
        || item.type === filter;
      const matchesQuery = !q || `${item.title || ''} ${item.message || ''} ${item.type || ''}`.toLowerCase().includes(q);
      return matchesFilter && matchesQuery;
    });
  }, [filter, notifications, query]);

  const acknowledge = async (id) => {
    try {
      const response = await api.post(`/notifications/${id}/acknowledge`);
      setNotifications((items) => items.map((item) => (item.id === id ? response.data.notification : item)));
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to acknowledge this alert.');
    }
  };

  const markAll = async () => {
    try {
      await api.post('/notifications/mark-all-read');
      setNotifications((items) => items.map((item) => ({ ...item, unread: false })));
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to acknowledge all alerts.');
    }
  };

  const clear = async (id) => {
    try {
      await api.delete(`/notifications/${id}`);
      setNotifications((items) => items.filter((item) => item.id !== id));
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'You do not have permission to remove this alert.');
    }
  };

  return (
    <main className="notify-page">
      {/* Hero */}
      <section className="notify-hero">
        <div>
          <p className="notify-eyebrow">
            <i className="notify-dot" aria-hidden="true" />
            ALERT CENTER
          </p>
          <h1>Stay ahead of every incident.</h1>
          <p>Review live plate detections, triage high-priority traffic alerts, and keep your response queue under control.</p>
        </div>

        <div className={`notify-hero-status ${unread > 0 ? 'has-unread' : 'all-clear'}`}>
          <span>Unread queue</span>
          <strong>{unread}</strong>
          <small>{unread ? 'Needs your review' : 'You are all caught up'}</small>
        </div>
      </section>

      {/* Clickable Top-Accented KPI Cards */}
      <section className="notify-stats">
        <button
          type="button"
          className={`ntf-kpi cyan ${filter === 'all' ? 'selected' : ''}`}
          onClick={() => setFilter('all')}
        >
          <div className="ntf-kpi-top">
            <span className="ntf-kpi-icon">▤</span>
            <small>Total activity</small>
          </div>
          <strong>{notifications.length}</strong>
          <p>All alert sources</p>
        </button>

        <button
          type="button"
          className={`ntf-kpi rose ${filter === 'unread' ? 'selected' : ''}`}
          onClick={() => setFilter((cur) => (cur === 'unread' ? 'all' : 'unread'))}
        >
          <div className="ntf-kpi-top">
            <span className="ntf-kpi-icon">!</span>
            <small>Unread alerts</small>
          </div>
          <strong>{unread}</strong>
          <p>{unread ? 'Click to triage queue' : 'No pending items'}</p>
        </button>

        <button
          type="button"
          className={`ntf-kpi amber ${filter === 'critical' ? 'selected' : ''}`}
          onClick={() => setFilter((cur) => (cur === 'critical' ? 'all' : 'critical'))}
        >
          <div className="ntf-kpi-top">
            <span className="ntf-kpi-icon">△</span>
            <small>High / Critical</small>
          </div>
          <strong>{critical}</strong>
          <p>Elevated attention</p>
        </button>

        <div className="ntf-kpi emerald static-kpi">
          <div className="ntf-kpi-top">
            <span className="ntf-kpi-icon">✓</span>
            <small>Acknowledged</small>
          </div>
          <strong>{completionPct}%</strong>
          <p>Queue completion</p>
          <div className="ntf-kpi-meter" aria-hidden="true">
            <span style={{ width: `${completionPct}%` }} />
          </div>
        </div>
      </section>

      {/* Delivery Rule Strip */}
      <section className="notification-rule-strip">
        <div>
          <p className="notify-eyebrow">DELIVERY RULE</p>
          <strong>{settings.criticalOnlyAlerts ? 'Critical events only' : 'All event severities'}</strong>
          <small>
            {settings.notifyInApp ? 'In-app enabled' : 'In-app disabled'} · {settings.notifyEmail ? 'Email enabled' : 'Email disabled'}
          </small>
        </div>
        <div className="rule-actions">
          <button type="button" className="rule-refresh-btn" onClick={() => load(true)} disabled={refreshing}>
            <span className={refreshing ? 'ntf-spin' : ''}>↻</span> Refresh
          </button>
          <Link to="/settings" className="rule-manage-link">Manage notification rules →</Link>
        </div>
      </section>

      {error && (
        <div className="notify-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>×</button>
        </div>
      )}

      {/* Filter Chips + Search + Acknowledge All */}
      <section className="notify-toolbar">
        <div className="notify-filter-list" role="tablist">
          {filters.map(([key, label]) => (
            <button
              type="button"
              key={key}
              className={filter === key ? 'active' : ''}
              onClick={() => setFilter(key)}
            >
              {label}
              {(countsByKey[key] || 0) > 0 && <b>{countsByKey[key]}</b>}
            </button>
          ))}
        </div>

        <div className="notify-toolbar-right">
          <label className="notify-search">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search plate or camera…"
            />
          </label>
          {unread > 0 && (
            <button type="button" className="mark-all" onClick={markAll}>
              ✓ Acknowledge all
            </button>
          )}
        </div>
      </section>

      {/* Inbox */}
      <section className="inbox-panel">
        <header>
          <div>
            <p className="notify-eyebrow">INBOX</p>
            <h2>{filter === 'all' ? 'Recent operational alerts' : filters.find(([key]) => key === filter)?.[1]}</h2>
          </div>
          <div className="inbox-header-actions">
            <button type="button" className="inbox-export-btn" disabled={!filtered.length} onClick={exportCsv}>
              ↓ Export CSV
            </button>
            <span className="inbox-count">{filtered.length} item{filtered.length === 1 ? '' : 's'}</span>
          </div>
        </header>

        {loading ? (
          <div className="notify-empty">
            <span className="ntf-loader" />
            <h3>Loading alert queue…</h3>
          </div>
        ) : filtered.length ? (
          <>
          <div className="notification-list">
            {filtered.slice(0, visibleCount).map((item) => {
              const sev = String(item.severity || 'low').toLowerCase();
              const isDetection = !['offline', 'system'].includes(item.type);
              return (
                <article
                  className={`notification-card ${item.unread ? 'is-unread' : 'is-read'}`}
                  style={{ borderLeft: `3px solid ${accentForType(item.type)}` }}
                  key={item.id}
                >
                  <div className={`notification-symbol ${item.type || 'system'}`}>
                    {icons[item.type] || '!'}
                  </div>

                  <div className="notification-content">
                    <div className="notification-heading">
                      <h3>{item.title}</h3>
                      {item.unread && <span className="new-badge">New</span>}
                    </div>
                    <p>{item.message}</p>
                    <div className="notification-meta">
                      <time>{relativeTime(item.createdAt || item.created_at || item.time)}</time>
                      <span className={`priority ${sev}`}>{item.severity || 'Low'} priority</span>
                      <span className="alert-source">
                        ● {item.type === 'offline' ? 'Camera network' : item.type === 'system' ? 'System' : 'AI detection'}
                      </span>
                      {isDetection && (
                        <Link to="/violations" className="alert-ledger-link">
                          Open Ledger →
                        </Link>
                      )}
                    </div>
                  </div>

                  <div className="notification-actions">
                    {item.unread && (
                      <button type="button" className="read-button" onClick={() => acknowledge(item.id)}>
                        Acknowledge
                      </button>
                    )}
                    <button
                      type="button"
                      className="dismiss-button"
                      aria-label={`Dismiss ${item.title}`}
                      onClick={() => clear(item.id)}
                    >
                      ×
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          {filtered.length > visibleCount && (
            <div className="notify-load-more">
              <button type="button" onClick={() => setVisibleCount((c) => c + 25)}>
                Show more alerts ({filtered.length - visibleCount} remaining)
              </button>
            </div>
          )}
          </>
        ) : (
          <div className="notify-empty">
            <span className="empty-check">✓</span>
            <h3>Nothing needs attention</h3>
            <p>Your selected notification queue is clear.</p>
          </div>
        )}
      </section>
    </main>
  );
}
