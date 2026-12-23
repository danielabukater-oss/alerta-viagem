import "@fontsource-variable/inter/wght.css";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { iniciarApp } from "./lib/app";
import { iniciarRelatorioErros } from "./lib/erros";

iniciarApp();
iniciarRelatorioErros();

createRoot(document.getElementById("root")!).render(<App />);
