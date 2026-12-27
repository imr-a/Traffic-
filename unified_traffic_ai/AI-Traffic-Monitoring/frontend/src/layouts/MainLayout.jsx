import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import TopNavbar from '../components/TopNavbar';
import { useAuthContext } from '../hooks/useAuthContext';
import { useThemeContext } from '../hooks/useThemeContext';
import api from '../services/api';

const NavIcon = ({ name }) => {
  const props = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.85,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className: 'shrink-0',
    'aria-hidden': true,
  };

  switch (name) {
    case 'dashboard':
      return <svg {...props}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>;
    case 'live':
      return <svg {...props}><circle cx="12" cy="12" r="3" /><path d="M5.6 18.4a9 9 0 0 1 0-12.8" /><path d="M18.4 5.6a9 9 0 0 1 0 12.8" /></svg>;
    case 'upload':
      return <svg {...props}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>;
    case 'helmet':
      return <svg {...props}><path d="M4 13a8 8 0 0 1 16 0v3a2 2 0 0 1-2 2h-3l-2-3H4z" /><line x1="9" y1="18" x2="15" y2="18" /></svg>;
    case 'speed':
      return <svg {...props}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>;
    case 'signal':
      return <svg {...props}><rect x="7" y="2" width="10" height="20" rx="3" /><circle cx="12" cy="7" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="12" cy="17" r="1.4" /></svg>;
    case 'plate':
      return <svg {...props}><rect x="3" y="6" width="18" height="12" rx="2" /><line x1="7" y1="12" x2="11" y2="12" /><line x1="14" y1="12" x2="17" y2="12" /></svg>;
    case 'results':
      return <svg {...props}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12" /></svg>;
    case 'violations':
      return <svg {...props}><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>;
    case 'challans':
      return <svg {...props}><path d="M4 2v20l3-2 3 2 2-2 2 2 3-2 3 2V2l-3 2-3-2-2 2-2-2-3 2z" /><line x1="8" y1="9" x2="16" y2="9" /><line x1="8" y1="13" x2="13" y2="13" /></svg>;
    case 'analytics':
      return <svg {...props}><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>;
    case 'research':
      return <svg {...props}><path d="M9 3h6" /><path d="M10 3v6l-4.5 7.5A2 2 0 0 0 7.2 20h9.6a2 2 0 0 0 1.7-3.5L14 9V3" /><line x1="8.5" y1="14" x2="15.5" y2="14" /></svg>;
    case 'heatmap':
      return <svg {...props}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></svg>;
    case 'reports':
      return <svg {...props}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="13" y2="17" /></svg>;
    case 'cameras':
      return <svg {...props}><rect x="2" y="6" width="14" height="12" rx="2" /><polygon points="22 8 16 12 22 16 22 8" /></svg>;
    case 'privacy':
      return <svg {...props}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><polyline points="9 12 11 14 15 10" /></svg>;
    case 'notifications':
      return <svg {...props}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>;
    case 'users':
      return <svg {...props}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
    case 'settings':
      return <svg {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>;
    case 'about':
      return <svg {...props}><circle cx="12" cy="12" r="9" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>;
    case 'logout':
      return <svg {...props}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>;
    default:
      return null;
  }
};

const NAV_GROUPS = [
  {
    title: 'Command',
    items: [
      { to: '/dashboard', icon: 'dashboard', label: 'Dashboard' },
      { to: '/camera', icon: 'live', label: 'Live Monitoring', roles: ['Admin', 'Operator'] },
      { to: '/upload', icon: 'upload', label: 'Analyse Video', roles: ['Admin', 'Operator'] },
    ],
  },
  {
    title: 'AI Enforcement',
    items: [
      { to: '/helmet-riding', icon: 'helmet', label: 'Helmet & Triple Riding', roles: ['Admin', 'Operator'] },
      { to: '/traffic-rules', icon: 'speed', label: 'Speed & Signal Rules', roles: ['Admin', 'Operator'] },
      { to: '/smart-signal', icon: 'signal', label: 'Smart Signal & Ambulance', roles: ['Admin', 'Operator'] },
      { to: '/plate-detection', icon: 'plate', label: 'Plate Detection', roles: ['Admin', 'Operator'] },
    ],
  },
  {
    title: 'Records & Billing',
    items: [
      { to: '/detection', icon: 'results', label: 'Detection Results' },
      { to: '/violations', icon: 'violations', label: 'Violation Ledger' },
      { to: '/challans', icon: 'challans', label: 'e-Challan Drafts', roles: ['Admin', 'Operator'] },
    ],
  },
  {
    title: 'Intelligence',
    items: [
      { to: '/analytics', icon: 'analytics', label: 'Telemetry & Analytics' },
      { to: '/research', icon: 'research', label: 'Research & Forecasting' },
      { to: '/heatmap', icon: 'heatmap', label: 'Traffic Heatmap' },
      { to: '/reports', icon: 'reports', label: 'Compliance Reports' },
    ],
  },
  {
    title: 'Administration',
    items: [
      { to: '/cameras', icon: 'cameras', label: 'Camera Network', roles: ['Admin'] },
      { to: '/privacy', icon: 'privacy', label: 'Privacy & Audit', roles: ['Admin', 'Operator'] },
      { to: '/notifications', icon: 'notifications', label: 'Notifications', showUnread: true },
      { to: '/users', icon: 'users', label: 'User Roles', roles: ['Admin'] },
      { to: '/settings', icon: 'settings', label: 'Settings', roles: ['Admin'] },
    ],
  },
];

function MainLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('trafficos_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const navigate = useNavigate();
  const { logout, user } = useAuthContext();
  const { theme, toggleTheme } = useThemeContext();
  const userRole = user?.role || 'Viewer';

  useEffect(() => {
    let active = true;
    const fetchUnread = async () => {
      try {
        const res = await api.get('/notifications?unread=true');
        if (active) setUnreadCount(Array.isArray(res.data) ? res.data.length : 0);
      } catch {
        // ignore unauthenticated states
      }
    };
    fetchUnread();
    const timer = window.setInterval(fetchUnread, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('trafficos_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && menuOpen) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const leave = () => {
    logout();
    navigate('/login');
  };

  const visibleGroups = NAV_GROUPS
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.roles || item.roles.includes(userRole)),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="min-h-screen bg-[#070B16] text-[#F8FAFC] flex flex-col font-sans">
      <a href="#main-workspace" className="skip-to-content">
        Skip to main content
      </a>

      {/* Fixed Sidebar for Desktop (collapsible) & Off-Canvas for Mobile/Tablet */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex flex-col bg-[#0B1528] backdrop-blur-2xl border-r border-[#253652] shadow-2xl transition-all duration-200 ease-in-out lg:translate-x-0 ${
          collapsed ? 'lg:w-[72px] w-64' : 'w-64'
        } ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}
        aria-label="Main navigation"
      >
        {/* Subtle cyan hairline along right edge top */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 right-0 w-px bg-gradient-to-b from-[#06D6E8]/40 via-transparent to-transparent"
        />

        {/* Brand Header + Collapse Toggle */}
        <div className={`flex items-center h-[72px] border-b border-[#253652]/80 shrink-0 ${collapsed ? 'lg:justify-center px-3 justify-between' : 'justify-between px-4'}`}>
          <NavLink
            to="/"
            className="flex items-center gap-2.5 text-[#F8FAFC] font-extrabold text-[17px] tracking-tight group"
            onClick={() => setMenuOpen(false)}
            title="TrafficOS Home"
          >
            <span className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#06D6E8] to-[#398BFF] flex items-center justify-center text-[#070B16] font-black text-sm shadow-lg shadow-cyan-500/20 group-hover:scale-105 transition-transform shrink-0">
              T
            </span>
            <span className={`tracking-tight ${collapsed ? 'lg:hidden' : ''}`}>
              Traffic<span className="text-[#06D6E8]">OS</span>
            </span>
          </NavLink>

          <button
            type="button"
            onClick={toggleCollapse}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-lg border border-[#253652] bg-[#111C30] text-[#94A3B8] hover:text-[#06D6E8] hover:border-[#06D6E8]/60 transition-colors cursor-pointer"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              {collapsed ? <polyline points="9 18 15 12 9 6" /> : <polyline points="15 18 9 12 15 6" />}
            </svg>
          </button>
        </div>

        {/* Grouped Navigation with ultra-thin dark scrollbar */}
        <div className={`sidebar-scroll py-3 flex-1 overflow-y-auto space-y-4 ${collapsed ? 'lg:px-2 px-3' : 'px-3'}`}>
          {visibleGroups.map((group) => (
            <div key={group.title}>
              <div className={`px-2.5 mb-1 text-[9.5px] font-mono font-bold uppercase tracking-[0.14em] text-[#64748B] ${collapsed ? 'lg:hidden' : ''}`}>
                {group.title}
              </div>
              <nav className="space-y-0.5" aria-label={group.title}>
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={collapsed ? item.label : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={({ isActive }) =>
                      `group relative flex items-center gap-2.5 py-[7px] rounded-xl text-[12px] font-medium transition-all duration-150 ${
                        collapsed ? 'lg:justify-center lg:px-0 px-2.5' : 'px-2.5'
                      } ${
                        isActive
                          ? 'text-[#F8FAFC] bg-[#06D6E8]/[0.12] border border-[#06D6E8]/25 font-semibold'
                          : 'text-[#94A3B8] border border-transparent hover:text-[#F8FAFC] hover:bg-[#111C30]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#06D6E8] shadow-[0_0_10px_#06D6E8]"
                          />
                        )}
                        <span className={isActive ? 'text-[#06D6E8]' : 'text-[#64748B] group-hover:text-[#94A3B8] transition-colors'}>
                          <NavIcon name={item.icon} />
                        </span>
                        <span className={`truncate flex-1 ${collapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                        {item.showUnread && unreadCount > 0 && (
                          <span
                            className={`px-1.5 py-0.5 rounded-full bg-[#F43F5E] text-[9px] font-mono font-extrabold text-white leading-none ${
                              collapsed ? 'lg:hidden' : ''
                            }`}
                          >
                            {unreadCount > 99 ? '99+' : unreadCount}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </nav>
            </div>
          ))}
        </div>

        {/* Compact Bottom Actions */}
        <div className={`border-t border-[#253652]/80 shrink-0 space-y-0.5 ${collapsed ? 'lg:p-2 p-3' : 'p-3'}`}>
          <NavLink
            to="/about"
            title={collapsed ? 'About Platform' : undefined}
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 py-[7px] rounded-xl text-[12px] font-medium transition-colors ${
                collapsed ? 'lg:justify-center lg:px-0 px-2.5' : 'px-2.5'
              } ${
                isActive
                  ? 'text-[#06D6E8] bg-[#06D6E8]/[0.1]'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C30]'
              }`
            }
          >
            <NavIcon name="about" />
            <span className={collapsed ? 'lg:hidden' : ''}>About Platform</span>
          </NavLink>

          <button
            type="button"
            onClick={leave}
            title={collapsed ? 'Sign Out' : undefined}
            className={`flex items-center gap-2.5 w-full py-[7px] rounded-xl text-[12px] font-semibold text-[#F43F5E] hover:text-rose-300 hover:bg-rose-500/10 transition-colors text-left cursor-pointer ${
              collapsed ? 'lg:justify-center lg:px-0 px-2.5' : 'px-2.5'
            }`}
          >
            <NavIcon name="logout" />
            <span className={collapsed ? 'lg:hidden' : ''}>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Backdrop */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main Workspace Content Container */}
      <div className={`flex flex-col flex-1 min-w-0 transition-all duration-200 ${collapsed ? 'lg:pl-[72px]' : 'lg:pl-64'}`}>
        <TopNavbar
          userName={user?.name || 'Operator'}
          userRole={userRole}
          theme={theme}
          onThemeToggle={toggleTheme}
          onMenuToggle={() => setMenuOpen((open) => !open)}
        />
        <main id="main-workspace" tabIndex={-1} className="flex-1 bg-[#070B16]">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default MainLayout;
