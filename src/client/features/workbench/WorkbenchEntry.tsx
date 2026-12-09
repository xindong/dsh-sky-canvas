import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "../../components/ui/button.tsx";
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
          <p>无界画布加载失败：{this.state.error}</p>
          <Button variant="outline" onClick={() => this.setState({ error: undefined })}>
            重试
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
