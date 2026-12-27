const VideoPlayer = ({ src, title = 'Video Preview' }) => {
  return (
    <div style={styles.wrapper}>
      <h4 style={styles.title}>{title}</h4>
      <video controls style={styles.video} src={src} />
    </div>
  );
};

const styles = {
  wrapper: {
    background: '#0f172a',
    borderRadius: '12px',
    padding: '12px',
  },
  title: { margin: '0 0 8px', color: '#f8fafc' },
  video: { width: '100%', borderRadius: '8px', background: '#000' },
};

export default VideoPlayer;
