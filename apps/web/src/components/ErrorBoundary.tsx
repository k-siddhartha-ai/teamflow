import { Component, type ErrorInfo, type ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';

interface State {
  hasError: boolean;
}

export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('TeamFlow UI error', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center px-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <CircleAlert className="h-9 w-9 text-rose-500 mx-auto mb-3" />
            <h1 className="text-lg font-bold">Something went wrong</h1>
            <p className="text-sm text-slate-500 mt-2">
              The interface hit an unexpected error. Your data is safe — try reloading the page.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Reload TeamFlow
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
