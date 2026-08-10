import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { applyResolvedTheme } from "./lib/theme";

applyResolvedTheme("system");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
