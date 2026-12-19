import { Component, type ReactNode } from 'react';
import { Button } from './kit';

/** One per route: a crash on one screen never takes the others with it. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-md px-5 py-24">
        <h1 className="font-display text-title">This screen broke</h1>
        <p className="mt-4 text-fog">Nothing you’ve recorded is lost. The rest of the app still works.</p>
        <p className="data mt-4 break-words text-sm text-fog">{this.state.error.message}</p>
        <Button variant="primary" className="mt-6" onClick={() => this.setState({ error: null })}>
          Try this screen again
        </Button>
      </div>
    );
  }
}
