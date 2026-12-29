import { createRoot } from "react-dom/client";
import { App } from "./app";
import "./plain.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
