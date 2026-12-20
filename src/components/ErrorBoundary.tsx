import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Une erreur inattendue est survenue.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('App ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#e8f0f9] text-[#102a4c] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#d3deec] rounded-[10px] p-6 shadow-sm">
            <h1 className="font-display font-bold text-[24px] m-0 mb-2">
              Erreur d&apos;application
            </h1>
            <p className="text-[14px] text-[#5d6b78] m-0 mb-4 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 rounded-[8px] bg-[#1a5db0] hover:bg-[#144a90] text-white font-semibold text-[14px] cursor-pointer"
            >
              Recharger l&apos;application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
