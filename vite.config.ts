import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { SERVICE_DISCLOSURE } from "./src/data/serviceDisclosure";
import { assertDisclosureReady } from "./src/data/serviceDisclosureGuard";

// The production build fails while the approved service disclosure is empty.
const requireServiceDisclosure = () => ({
  name: "require-service-disclosure",
  apply: "build" as const,
  configResolved(config: { mode: string }) {
    assertDisclosureReady(config.mode, SERVICE_DISCLOSURE);
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [requireServiceDisclosure(), react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
