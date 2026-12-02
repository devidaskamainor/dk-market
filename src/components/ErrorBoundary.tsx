import React from 'react';
import { reportClientError } from '../services/errorTracking';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    reportClientError(error, 'ErrorBoundary');
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '70vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            textAlign: 'center',
          }}
        >
          <h1 style={{ fontSize: 24, marginBottom: 8 }}>Something went wrong</h1>
          <p style={{ color: '#4b5563', maxWidth: 420, marginBottom: 16 }}>
            We encountered an unexpected display error. Your cart and account remain safe.
          </p>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                background: '#5e9400',
                color: '#fff',
                padding: '10px 18px',
                borderRadius: 6,
                fontWeight: 700,
              }}
            >
              Reload Page
            </button>
            <a
              href="/"
              style={{
                border: '1px solid #d1d5db',
                padding: '10px 18px',
                borderRadius: 6,
                fontWeight: 600,
              }}
            >
              Go Home
            </a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
