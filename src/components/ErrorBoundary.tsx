import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  screenName?: string;
  onResetWorkspace?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Catches unexpected React render/lifecycle errors so a single screen failure
 * shows a readable diagnostic card instead of a blank screen.
 */
export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : 'An unexpected rendering error occurred.';
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[PDSLB ErrorBoundary]', error, info.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (prevProps.screenName !== this.props.screenName && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  private handleClearAndReload = () => {
    try {
      window.localStorage.removeItem('pdslb_workspace_v1');
      window.localStorage.removeItem('pdslb_workspace_v2');
    } catch {
      // Ignore storage errors
    }
    this.props.onResetWorkspace?.();
    this.setState({ hasError: false, message: '' });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        style={{
          margin: '40px auto',
          maxWidth: '580px',
          padding: '24px 28px',
          borderRadius: '16px',
          background: 'rgba(10, 18, 46, 0.92)',
          border: '1.5px solid rgba(244, 63, 94, 0.65)',
          boxShadow: '0 0 28px rgba(244, 63, 94, 0.28)',
          color: '#f8fafc',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          alignItems: 'center',
        }}
      >
        <h2 style={{ fontSize: '1.2rem', color: '#fda4af', margin: 0 }}>
          Screen Error ({this.props.screenName ?? 'View'})
        </h2>
        <p style={{ fontSize: '0.88rem', color: '#cbd5e1', margin: 0 }}>
          {this.state.message}
        </p>
        <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
          <button
            type="button"
            onClick={this.handleRetry}
            style={{
              padding: '8px 16px',
              borderRadius: '999px',
              border: '1px solid #38f6ff',
              background: 'rgba(14, 116, 144, 0.5)',
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Retry View
          </button>
          <button
            type="button"
            onClick={this.handleClearAndReload}
            style={{
              padding: '8px 16px',
              borderRadius: '999px',
              border: '1px solid #f43fff',
              background: 'rgba(168, 85, 247, 0.35)',
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Clear Cached Data &amp; Retry
          </button>
        </div>
      </div>
    );
  }
}
