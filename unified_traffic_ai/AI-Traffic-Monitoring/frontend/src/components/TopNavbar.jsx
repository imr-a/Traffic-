import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthContext } from '../hooks/useAuthContext';
import { useThemeContext } from '../hooks/useThemeContext';
import api from '../services/api';

const PAGE_INDEX = [
  { to: '/dashboard', title: 'Dashboard', group: 'Pages', keywords: 'home command overview stats kpi', roles: null },
  { to: '/camera', title: 'Live Monitoring', group: 'Pages', keywords: 'live camera webcam stream feed junction', roles: ['Admin', 'Operator'] },
  { to: '/upload', title: 'Analyse Video', group: 'Pages', keywords: 'upload video yolo analyse analyze mp4 footage', roles: ['Admin', 'Operator'] },
  { to: '/helmet-riding', title: 'Helmet & Triple Riding', group: 'Pages', keywords: 'helmet no helmet triple riding rider bike motorcycle unified_traffic', roles: ['Admin', 'Operator'] },
  { to: '/traffic-rules', title: 'Speed & Signal Rules', group: 'Pages', keywords: 'speed overspeed wrong way red light stop line signal violation', roles: ['Admin', 'Operator'] },
  { to: '/smart-signal', title: 'Smart Signal & Ambulance', group: 'Pages', keywords: 'ambulance emergency priority green corridor adaptive signal timer junction', roles: ['Admin', 'Operator'] },
  { to: '/plate-detection', title: 'Plate Detection (ANPR)', group: 'Pages', keywords: 'number plate ocr anpr license scanner crop', roles: ['Admin', 'Operator'] },
  { to: '/detection', title: 'Detection Results', group: 'Pages', keywords: 'detection results output summary export', roles: null },
  { to: '/violations', title: 'Violation Ledger', group: 'Pages', keywords: 'violation ledger records cases incident evidence review', roles: null },
  { to: '/challans', title: 'e-Challan Drafts', group: 'Pages', keywords: 'challan echallan e-challan fine receipt pdf mv act billing', roles: ['Admin', 'Operator'] },
  { to: '/cameras', title: 'Camera Network', group: 'Pages', keywords: 'camera network ip online offline diagnostics reconnect feeds', roles: ['Admin'] },
  { to: '/analytics', title: 'Telemetry & Analytics', group: 'Pages', keywords: 'analytics charts telemetry distribution trend', roles: null },
  { to: '/research', title: 'Research & Forecasting', group: 'Pages', keywords: 'research benchmark reliability forecasting forecast weather day night rain fog hota idf1 mae gpu cpu fps latency', roles: null },
  { to: '/heatmap', title: 'Traffic Heatmap', group: 'Pages', keywords: 'heatmap density congestion thermal map zone', roles: null },
  { to: '/reports', title: 'Compliance Reports', group: 'Pages', keywords: 'reports compliance daily weekly monthly csv pdf json print', roles: null },
  { to: '/privacy', title: 'Privacy & Audit', group: 'Pages', keywords: 'privacy blur face plate redaction retention purge audit log', roles: ['Admin', 'Operator'] },
  { to: '/notifications', title: 'Notifications / Alerts', group: 'Pages', keywords: 'notifications alerts unread inbox critical', roles: null },
  { to: '/users', title: 'User Roles', group: 'Pages', keywords: 'users roles admin operator viewer access team', roles: ['Admin'] },
  { to: '/settings', title: 'Settings', group: 'Pages', keywords: 'settings config threshold confidence email sms', roles: ['Admin'] },
  { to: '/profile', title: 'My Profile', group: 'Pages', keywords: 'profile account password name', roles: null },
  { to: '/about', title: 'About Platform', group: 'Pages', keywords: 'about platform tech info', roles: null },
];

const TopNavbar = ({ userName, userRole = 'Viewer', onMenuToggle }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [network, setNetwork] = useState({ loading: true, total: 0, online: 0 });
  const [indexData, setIndexData] = useState({ cameras: [], violations: [], challans: [] });
  const [clock, setClock] = useState(() => new Date());
  const [menuOpen, setMenuOpen] = useState(false);

  const inputRef = useRef(null);
  const searchWrapRef = useRef(null);
  const dropdownRef = useRef(null);
  const navigate = useNavigate();
  const { logout } = useAuthContext();
  const { theme, setTheme } = useThemeContext();

  useEffect(() => {
    let active = true;
    const loadTelemetry = async () => {
      const canSeeChallans = ['Admin', 'Operator'].includes(userRole);
      const [camRes, notifRes, violRes, challanRes] = await Promise.allSettled([
        api.get('/cameras'),
        api.get('/notifications?unread=true'),
        api.get('/violations'),
        canSeeChallans ? api.get('/challans') : Promise.resolve({ data: { challans: [] } }),
      ]);
      if (!active) return;
      const cameras = camRes.status === 'fulfilled' && Array.isArray(camRes.value.data) ? camRes.value.data : [];
      const violations = violRes.status === 'fulfilled' && Array.isArray(violRes.value.data) ? violRes.value.data : [];
      const challans = challanRes.status === 'fulfilled' && Array.isArray(challanRes.value.data?.challans)
        ? challanRes.value.data.challans
        : [];

      if (camRes.status === 'fulfilled') {
        setNetwork({
          loading: false,
          total: cameras.length,
          online: cameras.filter((c) => String(c.status).toLowerCase() === 'online').length,
        });
      } else {
        setNetwork({ loading: false, total: 0, online: 0 });
      }
      if (notifRes.status === 'fulfilled') {
        setUnreadCount(Array.isArray(notifRes.value.data) ? notifRes.value.data.length : 0);
      }
      setIndexData({ cameras, violations, challans });
    };

    loadTelemetry();
    const poll = window.setInterval(loadTelemetry, 30000);
    const tick = window.setInterval(() => setClock(new Date()), 1000);
    return () => {
      active = false;
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, [userRole]);

  // Ctrl+K / Cmd+K quick focus + Escape close + outside click close
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
        inputRef.current?.focus();
      } else if (event.key === 'Escape') {
        setMenuOpen(false);
        setSearchOpen(false);
        if (document.activeElement === inputRef.current) {
          inputRef.current.blur();
        }
      }
    };
    const onClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
      if (searchWrapRef.current && !searchWrapRef.current.contains(event.target)) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  const searchResults = useMemo(() => {
    const allowedPages = PAGE_INDEX.filter((p) => !p.roles || p.roles.includes(userRole));
    const raw = searchQuery.trim().toLowerCase();
    if (!raw) {
      return allowedPages.slice(0, 6).map((p) => ({
        key: `page-${p.to}`,
        to: p.to,
        title: p.title,
        subtitle: 'Quick navigate',
        badge: 'PAGE',
        group: 'Pages',
      }));
    }

    const tokens = raw.split(/\s+/).filter(Boolean);
    const matchesAll = (haystack) => tokens.every((tok) => haystack.includes(tok));

    const scoredPages = allowedPages
      .map((p) => {
        const titleLow = p.title.toLowerCase();
        const hay = `${titleLow} ${p.keywords} ${p.to.toLowerCase()}`;
        if (!matchesAll(hay)) return null;
        const score = titleLow.startsWith(raw) ? 100 : titleLow.includes(raw) ? 80 : 50;
        return {
          score,
          key: `page-${p.to}`,
          to: p.to,
          title: p.title,
          subtitle: p.to,
          badge: 'PAGE',
          group: 'Pages',
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    const matchedViolations = indexData.violations
      .filter((v) => matchesAll(`#${v.id} ${v.licensePlate || ''} ${v.vehicle || ''} ${v.type || ''} ${v.location || ''} ${v.date || ''}`.toLowerCase()))
      .slice(0, 5)
      .map((v) => ({
        key: `viol-${v.id}`,
        to: `/violations/${v.id}`,
        title: `${v.licensePlate || v.vehicle || 'Vehicle'} — ${v.type}`,
        subtitle: `#${v.id} · ${v.location || 'Unknown location'}`,
        badge: 'RECORD',
        group: 'Violations',
      }));

    const matchedCameras = indexData.cameras
      .filter((c) => matchesAll(`${c.name || ''} ${c.location || ''} ${c.ip || ''} ${c.status || ''}`.toLowerCase()))
      .slice(0, 3)
      .map((c) => ({
        key: `cam-${c.id}`,
        to: userRole === 'Admin' ? `/cameras?search=${encodeURIComponent(c.name || '')}` : '/camera',
        title: c.name,
        subtitle: `${c.location} · ${c.ip} · ${c.status}`,
        badge: String(c.status).toUpperCase(),
        group: 'Cameras',
      }));

    const matchedChallans = indexData.challans
      .filter((ch) => matchesAll(`${ch.challanNumber || ''} ${ch.plateNumber || ''} ${ch.violationType || ''} ${ch.status || ''}`.toLowerCase()))
      .slice(0, 3)
      .map((ch) => ({
        key: `ch-${ch.id}`,
        to: '/challans',
        title: `${ch.challanNumber} · ${ch.plateNumber}`,
        subtitle: `${ch.violationType} · ₹${ch.fineAmount} (${ch.status})`,
        badge: 'CHALLAN',
        group: 'e-Challans',
      }));

    return [...scoredPages, ...matchedViolations, ...matchedCameras, ...matchedChallans];
  }, [searchQuery, userRole, indexData]);

  useEffect(() => {
    setActiveIndex(0);
  }, [searchQuery]);

  const goToResult = (item) => {
    if (!item) return;
    setSearchOpen(false);
    setSearchQuery('');
    inputRef.current?.blur();
    navigate(item.to);
  };

  const handleSearchKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSearchOpen(true);
      setActiveIndex((prev) => (searchResults.length ? (prev + 1) % searchResults.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSearchOpen(true);
      setActiveIndex((prev) => (searchResults.length ? (prev - 1 + searchResults.length) % searchResults.length : 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const picked = searchResults[activeIndex] || searchResults[0];
      if (picked) {
        goToResult(picked);
      } else if (searchQuery.trim()) {
        setSearchOpen(false);
        navigate(`/violations?search=${encodeURIComponent(searchQuery.trim())}`);
      }
    }
  };

  const handleSignOut = () => {
    setMenuOpen(false);
    logout();
    navigate('/login');
  };

  // Color-coded live network pill based on real feed availability
  const netState = network.loading
    ? 'loading'
    : network.total === 0 || network.online === 0
      ? 'offline'
      : network.online < network.total
        ? 'partial'
        : 'online';

  const netStyles = {
    online: {
      wrap: 'border-[#10B981]/30 bg-[#10B981]/[0.08] hover:border-[#10B981]/60',
      dot: 'bg-[#10B981]',
      label: 'text-[#6EE7B7]',
    },
    partial: {
      wrap: 'border-[#F59E0B]/35 bg-[#F59E0B]/[0.08] hover:border-[#F59E0B]/60',
      dot: 'bg-[#F59E0B]',
      label: 'text-[#FCD34D]',
    },
    offline: {
      wrap: 'border-[#F43F5E]/35 bg-[#F43F5E]/[0.08] hover:border-[#F43F5E]/60',
      dot: 'bg-[#F43F5E]',
      label: 'text-[#FDA4AF]',
    },
    loading: {
      wrap: 'border-[#253652] bg-[#111C30]/80',
      dot: 'bg-[#06D6E8]',
      label: 'text-[#06D6E8]',
    },
  }[netState];

  const networkLink = userRole === 'Admin' ? '/cameras' : '/dashboard';
  const initials = userName
    ? userName.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
    : 'OP';

  return (
    <header className="sticky top-0 z-20 relative flex items-center justify-between gap-3 h-[72px] px-4 lg:px-7 bg-[#0B1528]/92 backdrop-blur-xl border-b border-[#253652] shadow-[0_10px_30px_rgba(2,6,23,0.35)]">
      {/* Subtle bottom cyan hairline glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[#06D6E8]/45 to-transparent"
      />

      {/* Left: Mobile Menu + Command Search */}
      <div className="flex items-center gap-3 min-w-0 flex-1 max-w-[540px]">
        <button
          className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#111C30] border border-[#253652] text-[#94A3B8] hover:text-[#F8FAFC] hover:border-[#06D6E8]/50 transition-colors cursor-pointer shrink-0"
          type="button"
          onClick={onMenuToggle}
          aria-label="Open navigation"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="4" y1="6" x2="20" y2="6" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="18" x2="20" y2="18" />
          </svg>
        </button>

        <div className="relative flex items-center w-full" ref={searchWrapRef}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="absolute left-3.5 text-[#94A3B8] pointer-events-none"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <line x1="20" y1="20" x2="16.2" y2="16.2" />
          </svg>

          <input
            ref={inputRef}
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setSearchOpen(true);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search page, plate, camera, or incident…"
            aria-label="Global search"
            aria-expanded={searchOpen}
            aria-autocomplete="list"
            className="w-full h-10 pl-10 pr-20 text-xs sm:text-sm rounded-xl bg-[#111C30] border border-[#253652] text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#06D6E8] focus:ring-2 focus:ring-[#06D6E8]/20 transition-all"
          />

          <div className="absolute right-2.5 flex items-center gap-1.5">
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="inline-flex items-center justify-center w-5 h-5 rounded-md text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#253652]/60 cursor-pointer"
              >
                ×
              </button>
            )}
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[#94A3B8] bg-[#070B16] border border-[#253652] rounded-md">
              Ctrl K
            </kbd>
          </div>

          {searchOpen && (
            <div
              role="listbox"
              aria-label="Search suggestions"
              className="absolute left-0 right-0 top-[calc(100%+8px)] rounded-2xl border border-[#253652] bg-[#0B1528]/98 backdrop-blur-xl shadow-2xl shadow-black/60 p-2 z-50 max-h-[380px] overflow-y-auto"
            >
              {searchResults.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-[#94A3B8]">
                  No exact match for &ldquo;<strong className="text-[#F8FAFC]">{searchQuery}</strong>&rdquo;. Press <kbd className="px-1 py-0.5 rounded bg-[#111C30] border border-[#253652] font-mono text-[10px]">Enter</kbd> to search the Violation Ledger.
                </div>
              ) : (
                searchResults.map((item, idx) => {
                  const selected = idx === activeIndex;
                  const badgeStyle =
                    item.group === 'Violations'
                      ? 'text-[#FDA4AF] bg-[#F43F5E]/15 border-[#F43F5E]/35'
                      : item.group === 'Cameras'
                        ? 'text-[#6EE7B7] bg-[#10B981]/15 border-[#10B981]/35'
                        : item.group === 'e-Challans'
                          ? 'text-[#FCD34D] bg-[#F59E0B]/15 border-[#F59E0B]/35'
                          : 'text-[#06D6E8] bg-[#06D6E8]/12 border-[#06D6E8]/35';

                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => goToResult(item)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                        selected ? 'bg-[#111C30] border border-[#06D6E8]/50' : 'border border-transparent hover:bg-[#111C30]/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#F8FAFC] truncate">{item.title}</div>
                        <div className="text-[11px] font-mono text-[#94A3B8] truncate">{item.subtitle}</div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-md border text-[9px] font-mono font-extrabold tracking-wider shrink-0 ${badgeStyle}`}>
                        {item.badge}
                      </span>
                    </button>
                  );
                })
              )}
              <div className="mt-1.5 pt-1.5 px-2 border-t border-[#253652]/70 flex items-center justify-between text-[10px] font-mono text-[#64748B]">
                <span>↑ ↓ navigate · ↵ open · Esc close</span>
                <span>{searchResults.length} result{searchResults.length === 1 ? '' : 's'}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center: Clickable Live Network Pill + Seconds Clock */}
      <div className="hidden md:flex items-center gap-3 mx-2 shrink-0">
        <Link
          to={networkLink}
          title="Open camera network status"
          className={`flex items-center gap-2.5 h-10 px-3.5 rounded-xl border transition-colors ${netStyles.wrap}`}
        >
          <span className="relative flex w-2 h-2 shrink-0">
            <i className={`absolute inline-flex h-full w-full rounded-full opacity-65 animate-ping ${netStyles.dot}`} />
            <i className={`relative inline-flex w-2 h-2 rounded-full ${netStyles.dot}`} />
          </span>
          <div className="leading-none">
            <p className={`m-0 text-[9px] font-mono font-bold uppercase tracking-[0.14em] ${netStyles.label}`}>
              Live Network
            </p>
            <p className="m-0 mt-1 text-[11px] font-semibold text-[#F8FAFC]">
              {network.loading ? 'Syncing feeds…' : `${network.online}/${network.total} feeds reporting`}
            </p>
          </div>
        </Link>

        <div className="hidden xl:flex flex-col justify-center h-10 pl-3 border-l border-[#253652] leading-none">
          <p className="m-0 text-[9px] font-mono font-bold uppercase tracking-[0.14em] text-[#94A3B8]">
            Operations Time
          </p>
          <p className="m-0 mt-1 text-[11px] font-mono font-semibold text-[#F8FAFC] tabular-nums">
            {clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </p>
        </div>
      </div>

      {/* Right: Uniform h-10 Controls + Profile Dropdown */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Theme Toggle */}
        <button
          type="button"
          className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#111C30] border border-[#253652] text-[#94A3B8] hover:text-[#06D6E8] hover:border-[#06D6E8]/50 transition-colors cursor-pointer"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label="Toggle theme"
          title="Toggle theme"
        >
          {theme === 'dark' ? (
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          ) : (
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          )}
        </button>

        {/* Notifications Bell with Real Unread Count Badge */}
        <Link
          to="/notifications"
          aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
          title="Notifications"
          className="relative inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#111C30] border border-[#253652] text-[#94A3B8] hover:text-[#06D6E8] hover:border-[#06D6E8]/50 transition-colors"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F43F5E] border-2 border-[#0B1528] text-[9px] font-mono font-extrabold text-white flex items-center justify-center shadow-sm">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </Link>

        {/* Profile Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className={`relative flex items-center gap-2.5 h-10 pl-1.5 pr-3 rounded-xl bg-[#111C30] border transition-all text-xs cursor-pointer ${
              menuOpen ? 'border-[#06D6E8]/70 ring-2 ring-[#06D6E8]/15' : 'border-[#253652] hover:border-[#06D6E8]/45'
            }`}
          >
            <div className="relative w-7 h-7 rounded-lg bg-gradient-to-tr from-[#06D6E8] to-[#398BFF] flex items-center justify-center font-extrabold text-[#070B16] font-mono text-[11px] shrink-0">
              {initials}
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#10B981] border-2 border-[#111C30]" aria-label="Signed in" />
            </div>
            <div className="hidden sm:block text-left leading-tight">
              <div className="font-semibold text-[#F8FAFC] truncate max-w-[130px]">{userName || 'Operator'}</div>
              <div className="text-[10px] text-[#94A3B8]">{userRole === 'Admin' ? 'Administrator' : `${userRole} access`}</div>
            </div>
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`text-[#94A3B8] transition-transform ${menuOpen ? 'rotate-180 text-[#06D6E8]' : ''}`}
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-52 rounded-2xl border border-[#253652] bg-[#111C30]/98 backdrop-blur-xl shadow-2xl shadow-black/50 p-1.5 z-40"
            >
              <div className="px-3 py-2 border-b border-[#253652]/80 mb-1">
                <div className="text-xs font-bold text-[#F8FAFC] truncate">{userName || 'Operator'}</div>
                <div className="text-[10px] font-mono text-[#06D6E8] uppercase tracking-wider">{userRole}</div>
              </div>
              <Link
                role="menuitem"
                to="/profile"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#F8FAFC] hover:bg-[#0B1528] transition-colors"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className="text-[#94A3B8]">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
                </svg>
                Profile
              </Link>
              {userRole === 'Admin' && (
                <Link
                  role="menuitem"
                  to="/settings"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#F8FAFC] hover:bg-[#0B1528] transition-colors"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className="text-[#94A3B8]">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                  Settings
                </Link>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={handleSignOut}
                className="flex items-center gap-2.5 w-full px-3 py-2 mt-1 rounded-xl text-xs font-semibold text-[#F43F5E] hover:bg-rose-500/10 transition-colors cursor-pointer text-left"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default TopNavbar;
