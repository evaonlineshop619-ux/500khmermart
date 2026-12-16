import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-dark-surface text-dark-on-surface flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-sm bg-dark-surface-container border border-dark-outline-variant p-6 flex flex-col gap-4 text-center">
            <span
              className="material-symbols-outlined text-headline-lg text-dark-error mx-auto"
              aria-hidden="true"
            >
              error
            </span>
            <h1 className="font-headline text-headline-md text-dark-on-surface">
              Unable to load album
            </h1>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              Please refresh the page or check your permissions and try again.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mx-auto px-5 py-2.5 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:bg-dark-primary hover:text-dark-on-primary transition-colors cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
