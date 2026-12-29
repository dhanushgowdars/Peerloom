import { Component, type ReactNode } from "react";
import { Button, EmptyState } from "../ui";

/** A fault in one screen leaves the navigation in place. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <EmptyState
        title="This page has a fault"
        action={<Button onClick={() => location.reload()}>Reload the page</Button>}
      >
        <p role="alert">Nothing that you saved is lost. If it happens again, open another page.</p>
      </EmptyState>
    );
  }
}
