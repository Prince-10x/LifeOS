import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected application error occurred.' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('LifeOS ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendly = `${parsed.error} (${parsed.operationType} on ${parsed.path})`;
        }
      } catch {
        // plain text error
      }
      return (
        <div className="min-h-screen max-canvas flex items-center justify-center p-6">
          <div className="max-w-lg w-full max-card rounded-2xl overflow-hidden bg-[#FFFDF8] dark:bg-[#1C1917]">
            <div className="bg-[#FFEBE5] dark:bg-[#2B1713] px-6 py-4 border-b-2 border-[#181615] dark:border-[#49423A]">
              <h1 className="font-display text-lg font-extrabold text-[#181615] dark:text-[#FBF8F1]">
                Something went wrong in LifeOS
              </h1>
            </div>
            <div className="p-6">
              <p className="text-sm text-[#575049] dark:text-[#C5BEB2] break-words">{friendly}</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="max-btn mt-4 px-4 py-2 text-sm font-bold text-white bg-[#2446F5] rounded-xl"
              >
                Reload Application
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
