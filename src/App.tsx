/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Routes, Route } from "react-router-dom";
import Home from "./pages/Home";
import ProjectDetail from "./pages/ProjectDetail";
import GenerateStudio from "./pages/GenerateStudio";
import ProjectorMode from "./pages/ProjectorMode";
import OutputWindow from "./pages/OutputWindow";

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-[#0B0D10] text-zinc-100 font-sans selection:bg-emerald-500/30">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/project/:id" element={<ProjectDetail />} />
          <Route path="/project/:id/generate" element={<GenerateStudio />} />
          <Route path="/project/:id/projector" element={<ProjectorMode />} />
          <Route path="/project/:id/mapping" element={<ProjectorMode />} />
          <Route
            path="/project/:id/output/:screenId"
            element={<OutputWindow />}
          />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
