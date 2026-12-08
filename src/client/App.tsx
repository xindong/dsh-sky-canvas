import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { CanvasWorkspace } from "./features/canvases/CanvasWorkspace.tsx";
export function App() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 10_000 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <CanvasWorkspace />
    </QueryClientProvider>
  );
}
