import { Component, type ErrorInfo, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { CrashlyticsService } from "@/services/crashlytics";

interface ErrorBoundaryProps {
  /** Subtree protected by this boundary. */
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Root React error boundary that catches unexpected render exceptions and
 * presents a recovery screen instead of crashing the process.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  /**
   * Transitions the boundary into its fallback state when a child throws.
   *
   * @returns Updated state marking an error.
   */
  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  /**
   * Logs caught render errors during development.
   *
   * @param error The thrown error.
   * @param errorInfo React component stack trace.
   */
  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    if (__DEV__) {
      console.error("[ErrorBoundary]", error, errorInfo.componentStack);
    }
    CrashlyticsService.recordNonFatal(error, "ErrorBoundary", {
      componentStack: (errorInfo.componentStack ?? "unknown").slice(0, 500),
    });
  }

  private handleReset = (): void => {
    this.setState({ hasError: false });
  };

  /**
   * Renders the protected children or the recovery fallback UI.
   *
   * @returns Rendered React node.
   */
  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <View style={styles.container}>
        <Text style={styles.title}>Algo correu mal</Text>
        <Text style={styles.subtitle}>
          Ocorreu um erro inesperado. Toca abaixo para tentar novamente.
        </Text>
        <Pressable style={styles.button} onPress={this.handleReset}>
          <Text style={styles.buttonText}>Tentar novamente</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: "#111111",
    marginBottom: 8,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 15,
    color: "#555555",
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 22,
  },
  button: {
    backgroundColor: "#111111",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "600",
  },
});
