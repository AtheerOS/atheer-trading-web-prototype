import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected workstation error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('ATHEER Workstation ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#0B1120] p-6 text-slate-100">
          <div className="max-w-lg rounded-md border border-red-500/35 bg-[#11192C] p-6 space-y-4">
            <h1 className="font-display text-lg font-semibold text-red-300">
              ATHEER Workstation Recovery Notice
            </h1>
            <p className="text-xs leading-relaxed text-slate-300 font-mono break-all">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
            >
              Restore Workstation View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
