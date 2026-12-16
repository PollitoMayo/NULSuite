import { useState, useEffect } from "react";
import Login from "./pages/Login.js";
import Users, { User } from "./pages/Users.js";
import Characters from "./pages/Characters.js";
import Abilities from "./pages/Abilities.js";
import Moves from "./pages/Moves.js";
import Archetypes from "./pages/Archetypes.js";
import Items from "./pages/Items.js";
import Rewards from "./pages/Rewards.js";
import EconomyUserInventory from "./pages/EconomyUserInventory.js";
import EconomyUserHistory from "./pages/EconomyUserHistory.js";
import EconomyCommands from "./pages/EconomyCommands.js";
import Settings from "./pages/Settings.js";
import UpdateBanner from "./components/UpdateBanner.js";
import { getToken, clearToken } from "./hooks/useApi.js";

type View =
  | { page: "users" }
  | { page: "characters" }
  | { page: "abilities" }
  | { page: "moves" }
  | { page: "archetypes" }
  | { page: "items" }
  | { page: "rewards" }
  | { page: "economy-user-inventory"; user: User }
  | { page: "economy-user-history";   user: User }
  | { page: "bell" }
  | { page: "settings" }
  | { page: "user-characters"; user: User };

const NAV = [
  { id: "bell",              label: "B.E.L.L",     icon: "🤖" },
  { id: "users",             label: "Usuarios",    icon: "👥" },
  { id: "characters",        label: "Personajes",  icon: "⚔️" },
  { id: "abilities",         label: "Habilidades", icon: "⚡" },
  { id: "moves",             label: "Movimientos", icon: "🥊" },
  { id: "archetypes",        label: "Arquetipos",  icon: "🛡️" },
  { id: "items",             label: "Items",       icon: "💰" },
  { id: "rewards",           label: "Recompensas", icon: "🎁" },
  { id: "settings",          label: "Ajustes",     icon: "🔧" },
] as const;

export default function App() {
  const [authed, setAuthed]     = useState(!!getToken());
  const [view, setView]         = useState<View>({ page: "bell" });
  const [appVersion, setAppVersion] = useState("");

  useEffect(() => {
    window.api.getVersion().then(setAppVersion);
  }, []);

  if (!authed) return <Login onLogin={() => setAuthed(true)} />;

  const activeNav =
    view.page === "user-characters"         ? "users"
  : view.page === "economy-user-inventory"  ? "users"
  : view.page === "economy-user-history"    ? "users"
  : view.page;

  function renderContent() {
    if (view.page === "characters") return <Characters />;
    if (view.page === "abilities")  return <Abilities />;
    if (view.page === "moves")      return <Moves />;
    if (view.page === "archetypes") return <Archetypes />;
    if (view.page === "items")              return <Items />;
    if (view.page === "rewards")            return <Rewards />;
    if (view.page === "economy-user-inventory") {
      return <EconomyUserInventory user={view.user} onBack={() => setView({ page: "users" })} />;
    }
    if (view.page === "economy-user-history") {
      return <EconomyUserHistory user={view.user} onBack={() => setView({ page: "users" })} />;
    }
    if (view.page === "bell")               return <EconomyCommands />;
    if (view.page === "settings")           return <Settings />;
    if (view.page === "user-characters") {
      return (
        <Characters
          userFilter={view.user.username}
          userLabel={`@${view.user.username}`}
          onBack={() => setView({ page: "users" })}
        />
      );
    }
    return (
      <Users
        onCharacters={(user) => setView({ page: "user-characters", user })}
        onInventory={(user)  => setView({ page: "economy-user-inventory", user })}
        onHistory={(user)    => setView({ page: "economy-user-history", user })}
      />
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh" }}>
      <UpdateBanner />
    <div className="app-shell">
      {/* Sidebar */}
      <nav className="sidebar">
        <div className="sidebar-brand">NUL Admin</div>
        <div className="sidebar-section">
          <span className="sidebar-label">Menú</span>
          {NAV.map((item) => (
            <div
              key={item.id}
              className={`nav-item ${activeNav === item.id ? "active" : ""}`}
              onClick={() => setView({ page: item.id as View["page"] })}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.label}
            </div>
          ))}
        </div>
        <div className="sidebar-footer">
          {appVersion && (
            <div style={{ fontSize: 11, color: "var(--text-muted)", padding: "0 12px 8px", textAlign: "center" }}>
              v{appVersion}
            </div>
          )}
          <div className="nav-item" style={{ color: "var(--danger)" }}
            onClick={() => { clearToken(); setAuthed(false); }}>
            <span className="nav-icon">🚪</span>
            Salir
          </div>
        </div>
      </nav>

      {/* Content */}
      <main className="app-content">
        {renderContent()}
      </main>
    </div>
    </div>
  );
}
