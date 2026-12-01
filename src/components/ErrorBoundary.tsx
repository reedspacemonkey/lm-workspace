import { Component, ReactNode } from "react";
import { Shield } from "lucide-react";
import { Button } from "@/components/ui/button";

export class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; error: Error | null }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  componentDidCatch(error: Error, errorInfo: any) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }
  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };
  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="flex flex-col items-center justify-center h-screen w-full bg-background text-foreground p-8 text-center space-y-4"
        >
          <div className="p-4 bg-destructive/10 rounded-full text-destructive">
            <Shield className="w-12 h-12" />
          </div>
          <h1 className="text-2xl font-bold">Something went wrong</h1>
          <p className="text-muted-foreground max-w-md text-sm">
            The application encountered a runtime error. You can retry rendering or reload the workspace.
          </p>
          <pre className="p-4 bg-muted rounded-lg text-xs font-mono text-left overflow-auto max-h-48 w-full max-w-lg whitespace-pre-wrap break-words">
            {this.state.error?.message || "Unexpected rendering error"}
          </pre>
          <div className="flex items-center gap-2.5">
            <Button type="button" variant="outline" onClick={this.handleReset}>
              Try Again
            </Button>
            <Button type="button" onClick={() => window.location.reload()}>
              Reload Application
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
