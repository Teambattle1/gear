import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import App from "./App";
import GearChecklist from "./components/checklist/GearChecklist";
import { activeFlow, flowUrl, parseGearQr } from "./lib/gearQr";
import { getSsoToken } from "./lib/sso";
import "./styles/index.css";

// Et scannet label eller NFC-tag er adressen uden noget bagefter. Links fra EventDay og morgenbriefen har
// ?vis=log og åbner bare siden (med login, hvis det mangler).
const label = window.location.search ? null : parseGearQr(window.location.pathname);
// Er dagens pakkeliste i gang på telefonen (MY), lander scannet på listen dér.
const flow = label && activeFlow();
if (flow) window.location.replace(flowUrl(flow, label));
// Ikke logget ind i GEAR: MY kender måske telefonen. Er man heller ikke logget ind dér, sender MY videre
// til www.teambattle.dk.
else if (label && !getSsoToken()) window.location.replace(`https://my.eventday.dk/?gqr=${label}`);
else render();

function render() {
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <BrowserRouter>
        <App />
        <GearChecklist />
        <Toaster theme="dark" position="top-center" richColors />
      </BrowserRouter>
    </React.StrictMode>,
  );
}
