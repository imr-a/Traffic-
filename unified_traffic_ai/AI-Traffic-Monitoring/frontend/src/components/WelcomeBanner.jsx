const bannerStyle = {
  background: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%)',
  color: '#fff',
  padding: '40px',
  borderRadius: '16px',
  marginBottom: '24px',
  boxShadow: '0 10px 25px rgba(15, 23, 42, 0.12)',
};

const titleStyle = {
  margin: '0 0 8px',
  fontSize: '1.7rem',
  fontWeight: 800,
};

const descriptionStyle = {
  margin: 0,
  fontSize: '1rem',
  color: '#e2e8f0',
  lineHeight: 1.6,
};

function WelcomeBanner({ userName = 'Imran', time = 'morning' }) {
  const greetings = {
    morning: { emoji: '👋', text: 'Good morning' },
    afternoon: { emoji: '☀️', text: 'Good afternoon' },
    evening: { emoji: '🌙', text: 'Good evening' },
  };

  const greeting = greetings[time] || greetings.morning;

  return (
    <div style={bannerStyle}>
      <h1 style={titleStyle}>
        {greeting.emoji} Welcome {userName}!
      </h1>
      <p style={descriptionStyle}>
        Here is your live traffic overview with camera health, violation updates, and incident summaries.
      </p>
    </div>
  );
}

export default WelcomeBanner;
