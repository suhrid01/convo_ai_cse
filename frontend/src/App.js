import React from "react";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
// CSS is inline now

// Import components
import VoiceSupport from "./components/VoiceSupport";
import Dashboard from "./components/Dashboard";

function App() {
  return (
    <div className="App">
      <Router>
        <Routes>
          <Route path="/" element={<VoiceSupport />} />
          <Route path="/dashboard" element={<Dashboard />} />
        </Routes>
      </Router>
    </div>
  );
}

export default App;