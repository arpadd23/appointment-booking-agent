import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { loadedRecords } from "./records";
import { hu } from "./strings";
import "./styles.css";

// index.html carries the same title and description as a fallback for a visitor without JavaScript.
document.documentElement.lang = hu.lang;
document.title = hu.page.title;
document.querySelector("meta[name='description']")?.setAttribute("content", hu.page.description);

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App records={loadedRecords()} />
    </StrictMode>,
  );
}
