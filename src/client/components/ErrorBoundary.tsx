import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string | null;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || null };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled application error', error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-parchment px-4 dark:bg-zinc-950">
        <div className="w-full max-w-md rounded-2xl border border-ink/10 bg-white p-6 text-center shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
          <h1 className="font-display text-lg font-semibold text-ink dark:text-zinc-100">
            Something went wrong
          </h1>
          <p className="mt-2 text-sm text-ink/60 dark:text-zinc-400">
            An unexpected error interrupted this page. Reload to continue where
            you left off.
          </p>
          {this.state.message && (
            <p className="mt-3 break-words rounded-lg bg-ink/5 px-3 py-2 text-xs text-ink/60 dark:bg-zinc-800 dark:text-zinc-400">
              {this.state.message}
            </p>
          )}
          <button
            type="button"
            onClick={this.handleReload}
            className="mt-5 inline-flex h-9 items-center rounded-full bg-ink px-4 text-xs font-medium text-parchment transition hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-900"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}
