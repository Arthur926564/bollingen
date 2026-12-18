import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Mini } from "./Mini";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { api } from "./lib/api";
import { keepFocusOffClickedButtons } from "./lib/nav";
import { applyCachedTheme } from "./lib/theme";
import "./index.css";

// Before the first paint, so a dark theme never flashes light.
applyCachedTheme();
keepFocusOffClickedButtons(document);

// One bundle, two windows: the full app, or the small timer that follows you around.
const mini = api.windowLabel() === "mini";
const Root = mini ? Mini : App;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* Each view has its own boundary too (App.tsx); this one catches the rest. */}
    <ErrorBoundary compact={mini}>
      <Root />
    </ErrorBoundary>
  </StrictMode>,
);
