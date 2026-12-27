import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import './Cameras.css';

const emptyCamera = { name: '', location: '', ip: '', resolution: '1920x1080' };

export default function Cameras() {
  const [searchParams] = useSearchParams();
  const [cameras, setCameras] = useState([]);
  const [zoneStats, setZoneStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState(searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState('all'); // all | online | offline
  const [showAddModal, setShowAddModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedCamera, setSelectedCamera] = useState(null);
  const [formData, setFormData] = useState(emptyCamera);
  const [saving, setSaving] = useState(false);
  const [diagnosticCamera, setDiagnosticCamera] = useState(null);
  const [diagnostic, setDiagnostic] = useState(null);
  const [diagnosing, setDiagnosing] = useState(false);
  const [reconnectingIds, setReconnectingIds] = useState([]);
  const [sortBy, setSortBy] = useState('default'); // default | events | offline
  const [viewMode, setViewMode] = useState('grid'); // grid | list
  const [copiedIp, setCopiedIp] = useState('');

  const handleCopyIp = (ip) => {
    if (!ip) return;
    navigator.clipboard?.writeText(ip).catch(() => {});
    setCopiedIp(ip);
    window.setTimeout(() => setCopiedIp((cur) => (cur === ip ? '' : cur)), 1400);
  };

  const handleReconnectAllOffline = async () => {
    const offlineCams = cameras.filter((cam) => cam.status !== 'online');
    await Promise.all(offlineCams.map((cam) => handleReconnect(cam)));
  };

  const handleReconnect = async (camera) => {
    setReconnectingIds((prev) => [...new Set([...prev, camera.id])]);
    setError('');
    try {
      const response = await api.post(`/cameras/${camera.id}/diagnostics`);
      const updated = response.data.camera;
      setCameras((current) => current.map((item) => (item.id === camera.id ? updated : item)));
    } catch (reason) {
      setError(reason.response?.data?.error || `Reconnect attempt failed for ${camera.name}.`);
    } finally {
      setReconnectingIds((prev) => prev.filter((id) => id !== camera.id));
    }
  };

  const loadCameras = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cameraRes, zoneRes] = await Promise.allSettled([
        api.get('/cameras'),
        api.get('/heatmap/zones'),
      ]);
      if (cameraRes.status === 'fulfilled') {
        setCameras(Array.isArray(cameraRes.value.data) ? cameraRes.value.data : []);
      } else {
        throw new Error('Failed to load cameras');
      }
      if (zoneRes.status === 'fulfilled') {
        const map = {};
        (zoneRes.value.data?.zones || []).forEach((zone) => {
          if (zone.isCamera && zone.id) {
            map[zone.id] = {
              violationCount: zone.violationCount || 0,
              level: zone.level || 'LOW',
              intensity: zone.intensity || 0,
            };
          }
        });
        setZoneStats(map);
      }
    } catch {
      setError('Camera feeds could not be loaded. Check the API connection and try again.');
      setCameras([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCameras();
  }, [loadCameras]);

  useEffect(() => {
    setQuery(searchParams.get('search') || '');
  }, [searchParams]);

  const onlineCount = cameras.filter((camera) => camera.status === 'online').length;
  const offlineCount = cameras.length - onlineCount;
  const availability = cameras.length ? Math.round((onlineCount / cameras.length) * 100) : 0;

  const filteredCameras = useMemo(() => {
    const term = query.trim().toLowerCase();
    const list = cameras.filter((camera) => {
      const isOnline = camera.status === 'online';
      const matchesStatus = statusFilter === 'all'
        || (statusFilter === 'online' && isOnline)
        || (statusFilter === 'offline' && !isOnline);
      const matchesQuery = !term
        || [camera.name, camera.location, camera.ip].filter(Boolean).some((value) => value.toLowerCase().includes(term));
      return matchesStatus && matchesQuery;
    });
    if (sortBy === 'events') {
      return [...list].sort((a, b) => (zoneStats[`cam-${b.id}`]?.violationCount || 0) - (zoneStats[`cam-${a.id}`]?.violationCount || 0));
    }
    if (sortBy === 'offline') {
      return [...list].sort((a, b) => Number(a.status === 'online') - Number(b.status === 'online'));
    }
    return list;
  }, [cameras, query, statusFilter, sortBy, zoneStats]);

  const handleAddCamera = async (event) => {
    event.preventDefault();
    if (!formData.name.trim() || !formData.location.trim() || !formData.ip.trim()) return;
    setSaving(true);
    setError('');
    try {
      const response = await api.post('/cameras', formData);
      setCameras((current) => [...current, response.data.camera]);
      setFormData(emptyCamera);
      setShowAddModal(false);
    } catch {
      setError('Unable to add this camera. Please verify the feed details and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCamera = async (camera) => {
    setError('');
    try {
      const status = camera.status === 'online' ? 'offline' : 'online';
      const response = await api.put(`/cameras/${camera.id}`, { status });
      setCameras((current) => current.map((item) => (item.id === camera.id ? response.data.camera : item)));
    } catch {
      setError(`Unable to update ${camera.name}. Please try again.`);
    }
  };

  const handleDeleteCamera = async () => {
    if (!selectedCamera) return;
    setSaving(true);
    try {
      await api.delete(`/cameras/${selectedCamera.id}`);
      setCameras((current) => current.filter((camera) => camera.id !== selectedCamera.id));
      setShowDeleteModal(false);
      setSelectedCamera(null);
    } catch {
      setError(`Unable to remove ${selectedCamera.name}. Please try again.`);
    } finally {
      setSaving(false);
    }
  };

  const runDiagnostics = async (camera) => {
    setDiagnosticCamera(camera);
    setDiagnostic(null);
    setDiagnosing(true);
    try {
      const response = await api.post(`/cameras/${camera.id}/diagnostics`);
      setDiagnostic(response.data.diagnostic);
      setCameras((current) => current.map((item) => (item.id === camera.id ? response.data.camera : item)));
    } catch (reason) {
      setDiagnostic({ reachable: false, message: reason.response?.data?.error || 'Unable to run the camera health check.' });
    } finally {
      setDiagnosing(false);
    }
  };

  return (
    <main className="camera-page">
      {/* Hero Header */}
      <section className="camera-hero">
        <div>
          <p className="cam-eyebrow">
            <span className="live-pulse" aria-hidden="true" />
            NETWORK OPERATIONS
          </p>
          <h1>Camera control center</h1>
          <p>Monitor feed health, inspect logged incidents per channel, and manage every surveillance endpoint.</p>
        </div>
        <div className="camera-hero-actions">
          <button type="button" className="camera-secondary-btn" onClick={loadCameras} disabled={loading}>
            <span className={loading ? 'cam-spin' : ''}>↻</span>
            <span>{loading ? 'Refreshing…' : 'Refresh feeds'}</span>
          </button>
          <button type="button" className="camera-primary-btn" onClick={() => setShowAddModal(true)}>
            <span>＋</span>
            <span>Add camera</span>
          </button>
        </div>
      </section>

      {/* Clickable KPI Strip */}
      <section className="camera-kpis" aria-label="Camera network summary">
        <button
          type="button"
          className={`cam-kpi cyan ${statusFilter === 'all' ? 'selected' : ''}`}
          onClick={() => setStatusFilter('all')}
        >
          <div className="cam-kpi-top">
            <span className="cam-kpi-icon">▣</span>
            <small>Total channels</small>
          </div>
          <strong>{cameras.length}</strong>
          <em>Configured surveillance feeds</em>
        </button>

        <button
          type="button"
          className={`cam-kpi emerald ${statusFilter === 'online' ? 'selected' : ''}`}
          onClick={() => setStatusFilter((cur) => (cur === 'online' ? 'all' : 'online'))}
        >
          <div className="cam-kpi-top">
            <span className="cam-kpi-icon">●</span>
            <small>Online now</small>
          </div>
          <strong>{onlineCount}</strong>
          <em>{cameras.length ? `${availability}% network availability` : 'No feeds yet'}</em>
          <div className="cam-kpi-meter" aria-hidden="true">
            <span style={{ width: `${availability}%`, background: availability >= 80 ? '#10B981' : availability > 0 ? '#F59E0B' : '#F43F5E' }} />
          </div>
        </button>

        <button
          type="button"
          className={`cam-kpi amber ${statusFilter === 'offline' ? 'selected' : ''}`}
          onClick={() => setStatusFilter((cur) => (cur === 'offline' ? 'all' : 'offline'))}
        >
          <div className="cam-kpi-top">
            <span className="cam-kpi-icon">!</span>
            <small>Needs attention</small>
          </div>
          <strong>{offlineCount}</strong>
          <em>{offlineCount ? 'Click to isolate offline feeds' : 'All channels healthy'}</em>
        </button>

        <div className="cam-kpi violet static-kpi">
          <div className="cam-kpi-top">
            <span className="cam-kpi-icon">◎</span>
            <small>Network status</small>
          </div>
          <strong className="cam-kpi-word">{onlineCount > 0 ? 'Live' : 'Idle'}</strong>
          <em>Real-time endpoint sync</em>
        </div>
      </section>

      {/* Toolbar: Filter Pills + Search */}
      <section className="camera-toolbar">
        <div className="camera-toolbar-left">
          <div className="camera-toolbar-title">
            <h2>Active network</h2>
            <span>{filteredCameras.length} of {cameras.length} feeds shown</span>
          </div>
          <div className="camera-filter-pills" role="tablist">
            <button
              type="button"
              className={statusFilter === 'all' ? 'active' : ''}
              onClick={() => setStatusFilter('all')}
            >
              All <b>{cameras.length}</b>
            </button>
            <button
              type="button"
              className={statusFilter === 'online' ? 'active online' : ''}
              onClick={() => setStatusFilter('online')}
            >
              Online <b>{onlineCount}</b>
            </button>
            <button
              type="button"
              className={statusFilter === 'offline' ? 'active offline' : ''}
              onClick={() => setStatusFilter('offline')}
            >
              Offline <b>{offlineCount}</b>
            </button>
          </div>
          {offlineCount > 0 && (
            <button
              type="button"
              className="cam-reconnect-all-btn"
              disabled={reconnectingIds.length > 0}
              onClick={handleReconnectAllOffline}
            >
              ↻ {reconnectingIds.length ? 'Reconnecting…' : `Reconnect offline (${offlineCount})`}
            </button>
          )}
        </div>

        <div className="cam-toolbar-right">
          <select
            className="cam-sort-select"
            aria-label="Sort cameras"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="default">Sort: Default</option>
            <option value="events">Sort: Most events</option>
            <option value="offline">Sort: Offline first</option>
          </select>
          <div className="cam-view-toggle" role="group" aria-label="View layout">
            <button type="button" className={viewMode === 'grid' ? 'active' : ''} onClick={() => setViewMode('grid')}>Grid</button>
            <button type="button" className={viewMode === 'list' ? 'active' : ''} onClick={() => setViewMode('list')}>List</button>
          </div>
          <label className="camera-search">
          <svg className="search-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name, area, or IP address…"
          />
          {query && (
            <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">
              ×
            </button>
          )}
        </label>
        </div>
      </section>

      {error && (
        <div className="camera-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss">×</button>
        </div>
      )}

      {/* Camera Grid */}
      {loading ? (
        <div className="camera-empty">
          <span className="camera-loader" />
          <p>Loading camera network…</p>
        </div>
      ) : (
        <section className={`camera-grid ${viewMode === 'list' ? 'is-list' : ''}`}>
          {filteredCameras.map((camera, index) => {
            const reconnecting = reconnectingIds.includes(camera.id);
            const online = camera.status === 'online' && !reconnecting;
            const stat = zoneStats[`cam-${camera.id}`] || { violationCount: 0, level: 'LOW', intensity: 0 };
            return (
              <article className={`camera-card ${online || reconnecting ? '' : 'card-offline'}`} key={camera.id}>
                {/* Tactical HUD Preview */}
                <div className={`camera-preview ${online ? 'is-online' : 'is-offline'}`}>
                  <div className="camera-preview-grid" />
                  <div className="hud-corner tl" />
                  <div className="hud-corner tr" />
                  <div className="hud-corner bl" />
                  <div className="hud-corner br" />

                  <div className="hud-top-bar">
                    <span className="camera-index">CAM-{String(index + 1).padStart(2, '0')}</span>
                    <div className="hud-top-right">
                      <span className="hud-res">{camera.resolution || '1920x1080'}</span>
                      <span
                        className={`camera-status-dot ${reconnecting ? 'reconnecting' : online ? 'online' : 'offline'}`}
                        style={reconnecting ? { color: '#F59E0B', borderColor: 'rgba(245,158,11,0.5)', background: 'rgba(245,158,11,0.12)' } : undefined}
                      >
                        <i style={reconnecting ? { background: '#F59E0B' } : undefined} />
                        {reconnecting ? 'RECONNECTING' : online ? 'LIVE' : 'OFFLINE'}
                      </span>
                    </div>
                  </div>

                  {reconnecting ? (
                    <div className="hud-center-offline">
                      <span className="camera-loader" aria-hidden="true" />
                      <span className="no-signal-pill" style={{ color: '#FDE68A', borderColor: 'rgba(245,158,11,0.45)' }}>
                        RECONNECTING…
                      </span>
                    </div>
                  ) : online ? (
                    <div className="hud-center-live">
                      <div className="reticle">
                        <span className="reticle-ring" />
                        <span className="reticle-core" />
                      </div>
                      <span className="hud-signal-text">SECURE FEED ACTIVE</span>
                    </div>
                  ) : (
                    <div className="hud-center-offline">
                      <span className="no-signal-pill">NO SIGNAL</span>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                        <button type="button" className="hud-diagnose-cta" onClick={() => handleReconnect(camera)}>
                          ↻ Reconnect
                        </button>
                        <button type="button" className="hud-diagnose-cta" onClick={() => runDiagnostics(camera)}>
                          Diagnostics →
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="hud-bottom-bar">
                    <div className="signal-bars" aria-label={online ? 'Signal strong' : 'No signal'}>
                      <span className={online ? 'on' : ''} />
                      <span className={online ? 'on' : ''} />
                      <span className={online ? 'on' : ''} />
                      <span className={online ? 'on' : ''} />
                    </div>
                    <Link
                      to={`/violations?search=${encodeURIComponent(camera.name || '')}`}
                      className={`hud-incident-pill ${stat.violationCount > 0 ? 'has-events' : ''}`}
                      title={`View logged events for ${camera.name}`}
                    >
                      {stat.violationCount} logged event{stat.violationCount === 1 ? '' : 's'} →
                    </Link>
                  </div>
                </div>

                {/* Card Body */}
                <div className="camera-card-body">
                  <div className="camera-name-row">
                    <div className="min-w-0">
                      <h3>{camera.name}</h3>
                      <p>#{String(camera.id).padStart(4, '0')} · Traffic surveillance</p>
                    </div>
                    <span className={`camera-health ${online ? 'healthy' : 'warning'}`}>
                      {online ? 'Healthy' : 'Attention'}
                    </span>
                  </div>

                  <dl className="camera-details">
                    <div>
                      <dt>Location</dt>
                      <dd title={camera.location}>{camera.location}</dd>
                    </div>
                    <div>
                      <dt>Network address</dt>
                      <dd className="mono-val">
                        <button
                          type="button"
                          className="cam-ip-copy"
                          onClick={() => handleCopyIp(camera.ip)}
                          title="Click to copy IP address"
                        >
                          {copiedIp === camera.ip ? 'Copied!' : camera.ip}
                        </button>
                      </dd>
                    </div>
                    <div>
                      <dt>Last signal</dt>
                      <dd>{camera.lastSeen || 'Awaiting signal'}</dd>
                    </div>
                    <div>
                      <dt>Health checks</dt>
                      <dd>{camera.uptimeSeconds || 0} passed</dd>
                    </div>
                  </dl>

                  {camera.offlineReason && (
                    <p className="camera-offline-reason">Offline reason: {camera.offlineReason}</p>
                  )}

                  <div className="camera-card-actions">
                    <button type="button" className="camera-toggle" onClick={() => handleToggleCamera(camera)}>
                      {online ? '■ Stop feed' : '▶ Start feed'}
                    </button>
                    <button type="button" className="camera-diagnostic-btn" onClick={() => runDiagnostics(camera)}>
                      Diagnostics
                    </button>
                    <Link to="/heatmap" className="camera-link-btn" title="View on heatmap">
                      ◎
                    </Link>
                    <button
                      type="button"
                      className="camera-icon-btn"
                      aria-label={`Remove ${camera.name}`}
                      onClick={() => {
                        setSelectedCamera(camera);
                        setShowDeleteModal(true);
                      }}
                    >
                      ⌫
                    </button>
                  </div>
                </div>
              </article>
            );
          })}

          {!filteredCameras.length && (
            <div className="camera-empty">
              <span className="empty-glyph">⌕</span>
              <h3>No camera feeds found</h3>
              <p>Try clearing your filter/search or add a new camera channel.</p>
            </div>
          )}
        </section>
      )}

      {/* Add Camera Modal */}
      {showAddModal && (
        <div className="camera-modal-backdrop" onMouseDown={() => setShowAddModal(false)}>
          <form className="camera-modal" onSubmit={handleAddCamera} onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setShowAddModal(false)}>×</button>
            <p className="cam-eyebrow">NEW INPUT SOURCE</p>
            <h2>Add a camera feed</h2>
            <p className="modal-intro">Connect a surveillance channel to the traffic operations network.</p>
            <div className="camera-form-grid">
              <label>
                Camera name
                <input required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} placeholder="e.g. East Gate Camera" />
              </label>
              <label>
                Location
                <input required value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} placeholder="e.g. East Gate Junction" />
              </label>
              <label className="span-two">
                IP address or stream URL
                <input required value={formData.ip} onChange={(e) => setFormData({ ...formData, ip: e.target.value })} placeholder="e.g. 192.168.1.104" />
              </label>
              <label>
                Default resolution
                <select value={formData.resolution} onChange={(e) => setFormData({ ...formData, resolution: e.target.value })}>
                  <option>1920x1080</option>
                  <option>1280x720</option>
                  <option>640x480</option>
                </select>
              </label>
            </div>
            <div className="modal-actions">
              <button type="button" className="camera-secondary-btn" onClick={() => setShowAddModal(false)}>Cancel</button>
              <button className="camera-primary-btn" disabled={saving}>{saving ? 'Adding…' : 'Add camera feed'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Modal */}
      {showDeleteModal && selectedCamera && (
        <div className="camera-modal-backdrop" onMouseDown={() => setShowDeleteModal(false)}>
          <section className="camera-modal delete-modal" onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setShowDeleteModal(false)}>×</button>
            <span className="delete-symbol">!</span>
            <h2>Remove camera feed?</h2>
            <p>“{selectedCamera.name}” will be removed from this monitoring network. This cannot be undone.</p>
            <div className="modal-actions">
              <button type="button" className="camera-secondary-btn" onClick={() => setShowDeleteModal(false)}>Keep feed</button>
              <button type="button" className="camera-danger-btn" disabled={saving} onClick={handleDeleteCamera}>
                {saving ? 'Removing…' : 'Remove feed'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Diagnostics Modal */}
      {diagnosticCamera && (
        <div className="camera-modal-backdrop" onMouseDown={() => setDiagnosticCamera(null)}>
          <section className="camera-modal diagnostics-modal" onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setDiagnosticCamera(null)}>×</button>
            <p className="cam-eyebrow">CAMERA DIAGNOSTICS</p>
            <h2>{diagnosticCamera.name}</h2>
            {diagnosing ? (
              <p className="modal-intro">Checking the configured stream endpoint on the private camera network…</p>
            ) : (
              <div className="diagnostic-result">
                <span className={diagnostic?.reachable ? 'diagnostic-good' : 'diagnostic-bad'}>
                  {diagnostic?.reachable ? '● Endpoint reachable' : '● Endpoint unavailable'}
                </span>
                <dl>
                  <div><dt>Target</dt><dd>{diagnostic?.target || 'Not available'}</dd></div>
                  <div><dt>Latency</dt><dd>{diagnostic?.latencyMs != null ? `${diagnostic.latencyMs} ms` : 'No response'}</dd></div>
                  <div><dt>Checked</dt><dd>{diagnostic?.checkedAt ? new Date(diagnostic.checkedAt).toLocaleString() : 'Just now'}</dd></div>
                </dl>
                <p>{diagnostic?.message}</p>
                <small>Health checks only contact configured private or loopback camera addresses.</small>
              </div>
            )}
            <div className="modal-actions">
              <button type="button" className="camera-secondary-btn" onClick={() => setDiagnosticCamera(null)}>Close</button>
              <button type="button" className="camera-primary-btn" disabled={diagnosing} onClick={() => runDiagnostics(diagnosticCamera)}>
                Run again
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
