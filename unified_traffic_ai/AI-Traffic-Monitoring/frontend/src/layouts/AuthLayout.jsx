import { Outlet } from 'react-router-dom';

function AuthLayout() {
  return (
    <div style={{ minHeight: '100vh', background: '#020617' }}>
      <Outlet />
    </div>
  );
}

export default AuthLayout;
