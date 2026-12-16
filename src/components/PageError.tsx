import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { copyText } from '../lib/clipboard';

interface Props {
  children: ReactNode;
  /** The page's address: moving to another page clears the problem and tries again. */
  resetKey?: string;
  /** The whole app failed, not one page: offer the way home as a full reload. */
  whole?: boolean;
}

interface State {
  error: Error | null;
  stack: string;
  at: string;
  copied: boolean;
}

/** The newest problem, kept on this device so it can still be read after Keel is reloaded. */
const LAST_ERROR_KEY = 'keel.lastError.v1';

/** A page that goes wrong shows what happened and a way on, instead of taking the whole app down to a blank screen.
 *  The rest of Keel (the top bar, other pages) keeps working. */
export class PageError extends Component<Props, State> {
  state: State = { error: null, stack: '', at: '', copied: false };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)), at: new Date().toISOString(), copied: false };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    const stack = `${error instanceof Error ? error.stack ?? '' : ''}\n${info.componentStack ?? ''}`.trim();
    this.setState({ stack });
    console.error('Keel: a page stopped working', error);
    try {
      localStorage.setItem(LAST_ERROR_KEY, JSON.stringify({ message: String((error as Error)?.message ?? error), page: location.pathname, at: new Date().toISOString() }));
    } catch { /* private window: nothing kept */ }
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null, stack: '', copied: false });
  }

  details() {
    const { error, stack, at } = this.state;
    return [
      `Page: ${location.pathname}${location.search}`,
      `When: ${at}`,
      `Device: ${navigator.userAgent}`,
      `Problem: ${error?.name ?? 'Error'}: ${error?.message ?? ''}`,
      '',
      stack.split('\n').slice(0, 14).join('\n'),
    ].join('\n');
  }

  render() {
    const { error, copied } = this.state;
    if (!error) return this.props.children;
    const button = 'inline-flex min-h-[44px] items-center justify-center rounded-md px-4 text-[15px] font-semibold';
    return (
      <div className={this.props.whole ? 'min-h-screen bg-[var(--paper)]' : undefined}>
      <div className="mx-auto flex max-w-[720px] flex-col gap-4 p-4 sm:p-6" role="alert">
        <div className="flex flex-col gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]">
          <h1 className="m-0 text-[20px] font-semibold text-[var(--ink)]">This page hit a problem</h1>
          <p className="m-0 text-[15px] leading-snug text-[var(--ink)]">
            Keel stopped this page rather than freeze. {this.props.whole ? 'Reload to start again.' : 'The rest of Keel still works: use the top bar, or reload to try this page again.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => location.reload()} className={`${button} bg-[var(--accent)] text-[var(--on-accent)]`}>Reload Keel</button>
            <a href="/" className={`${button} border border-[var(--line-strong)] text-[var(--ink)]`}>Go to Home</a>
            <button type="button" className={`${button} border border-[var(--line-strong)] text-[var(--ink)]`}
              onClick={() => { void copyText(this.details()).then((ok) => this.setState({ copied: ok })); }}>
              {copied ? 'Copied' : 'Copy what went wrong'}
            </button>
          </div>
          <details className="text-[13px] text-[var(--ink-muted)]">
            <summary className="cursor-pointer select-none py-1 font-medium text-[var(--link)]">What went wrong</summary>
            <p className="m-0 mt-1">If this keeps happening, send Claude a screenshot of this, or paste what Copy what went wrong copies.</p>
            <pre className="m-0 mt-2 max-h-[260px] overflow-auto whitespace-pre-wrap break-words rounded-md bg-[var(--surface-2)] p-3 text-[12px] text-[var(--ink)]">{this.details()}</pre>
          </details>
        </div>
      </div>
      </div>
    );
  }
}
