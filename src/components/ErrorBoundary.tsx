import React from 'react';
import { RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  title?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('EvidFit UI ErrorBoundary caught:', error);
  }

  handleHardRefresh = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Ignore cleanup failures
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <section className="card stack" role="alert">
          <h2 className="card-title">{this.props.title ?? 'This view ran into a loading error'}</h2>
          <p className="card-subtitle">
            {this.state.errorMessage}
          </p>
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={this.handleHardRefresh}
            >
              <RefreshCw size={14} aria-hidden="true" /> Clear Cache &amp; Reload
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            >
              Try Again
            </button>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}
