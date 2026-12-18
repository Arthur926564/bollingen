import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Mini } from "./Mini";
import { api } from "./lib/api";
import { keepFocusOffClickedButtons } from "./lib/nav";
import { applyCachedTheme } from "./lib/theme";
import "./index.css";

// Before the first paint, so a dark theme never flashes light.
applyCachedTheme();
keepFocusOffClickedButtons(document);

// One bundle, two windows: the full app, or the small timer that follows you around.
const Root = api.windowLabel() === "mini" ? Mini : App;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
