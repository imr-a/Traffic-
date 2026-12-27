import './Footer.css';

const Footer = ({ text = 'AI Traffic Monitoring Dashboard' }) => {
  const currentYear = new Date().getFullYear();
  return <footer className="platform-footer"><div className="platform-footer-inner"><div className="footer-health"><span className="footer-pulse"><i /></span><span><strong>System operational</strong><small>All core services available</small></span></div><p className="footer-copy">© {currentYear} <b>{text}</b><span>·</span> Traffic intelligence workspace</p><div className="footer-stack"><span>React</span><span>YOLO</span><span>Flask API</span></div></div></footer>;
};

export default Footer;
