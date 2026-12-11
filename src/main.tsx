import { createRoot } from "react-dom/client";

// Placeholder until the web app lands (see ROADMAP.md, day 3).
function App() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 640, margin: "15vh auto", padding: 24 }}>
      <h1>UnderStudy</h1>
      <p>Your team's knowledge, on call for every AI agent. It notices when it's wrong and heals itself.</p>
      <p>The web app is on its way. The MCP server is live at <code>/mcp/&lt;workspace-key&gt;</code>.</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
