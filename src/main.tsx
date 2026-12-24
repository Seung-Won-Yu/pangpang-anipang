import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Crash } from "./game/Crash";
import Game from "./game/Game";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Crash>
      <Game />
    </Crash>
  </StrictMode>,
);
