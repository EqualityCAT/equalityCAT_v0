import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('SignBridge failed to render:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <main style={{
          minHeight: '100vh', padding: '32px', boxSizing: 'border-box',
          display: 'grid', placeItems: 'center', background: '#f5f8f7',
          color: '#173f45', fontFamily: 'Inter, system-ui, sans-serif'
        }}>
          <section style={{
            width: 'min(680px, 100%)', background: '#fff', border: '1px solid #dce8e4',
            borderRadius: '18px', padding: '28px', boxShadow: '0 16px 50px rgba(20, 60, 55, .08)'
          }}>
            <div style={{ color: '#b45309', fontWeight: 700, marginBottom: '10px' }}>
              SignBridge could not start
            </div>
            <h1 style={{ margin: '0 0 12px', fontSize: '25px' }}>There was an application error.</h1>
            <p style={{ lineHeight: 1.6, color: '#52666a' }}>
              Please check the terminal and browser console. The error is shown below to help troubleshooting.
            </p>
            <pre style={{
              whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', padding: '14px',
              background: '#f3f6f5', borderRadius: '10px', color: '#7f1d1d', fontSize: '13px'
            }}>{String(this.state.error?.stack || this.state.error)}</pre>
            <button onClick={() => window.location.reload()} style={{
              border: 0, borderRadius: '9px', padding: '12px 17px', background: '#087f70',
              color: '#fff', fontWeight: 700, cursor: 'pointer'
            }}>Reload application</button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element not found. Check that index.html contains <div id="root"></div>.');
}

createRoot(rootElement).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js').catch((error) => {
      console.warn('SignBridge service worker registration failed:', error);
    });
  });
}
