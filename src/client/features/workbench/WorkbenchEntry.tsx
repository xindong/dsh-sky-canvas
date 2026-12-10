import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "../../components/ui/button.tsx";
import { translate } from "../../i18n/index.ts";
import type { WorkbenchProps } from "./host.ts";
import { Workbench } from "./Workbench.tsx";

class WorkbenchBoundary extends Component<{ children: ReactNode }, { error?: string }> {
  state: { error?: string } = {};
  static getDerivedStateFromError(error: unknown) {
    return { error: String(error) };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`sky-canvas: ${error.message}`, error.stack, info.componentStack);
  }
  render() {
    if (this.state.error)
      return (
        <section role="alert" className="sky:p-6">
          <p>{translate("host.failed", { error: this.state.error })}</p>
          <Button variant="outline" onClick={() => this.setState({ error: undefined })}>
            {translate("host.retry")}
          </Button>
        </section>
      );
    return this.props.children;
  }
}
export function WorkbenchEntry(props: WorkbenchProps) {
  return (
    <WorkbenchBoundary>
      <Workbench {...props} />
    </WorkbenchBoundary>
  );
}
