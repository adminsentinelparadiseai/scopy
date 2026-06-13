import React, { useState, useEffect } from "react";
import ClientScheduler from "./components/ClientScheduler";
import OwnerPortal from "./components/OwnerPortal";
import Logo from "./components/Logo";
import { Calendar, Settings, Compass, HelpCircle } from "lucide-react";
import { initAuth } from "./firebase";
import { User } from "firebase/auth";

export default function App() {
  const [currentView, setCurrentView] = useState<"scheduler" | "admin">("scheduler");
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);

  useEffect(() => {
    // Check if user is already authenticated
    const unsubscribe = initAuth((user: User) => {
      if (user) {
        setIsAdminAuthenticated(true);
      } else {
        setIsAdminAuthenticated(false);
      }
    });

    return () => unsubscribe();
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col font-sans selection:bg-amber-500/20 selection:text-amber-300 pb-12">
      {/* Top Elite Navigation Header - Glass Bento Style */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <header className="flex justify-between items-center bg-slate-900/80 backdrop-blur-md px-6 sm:px-8 py-4 rounded-3xl border border-slate-800 shadow-2xl flex-wrap gap-4">
          {/* Logo area */}
          <div 
            onClick={() => setCurrentView("scheduler")}
            className="flex items-center gap-3 cursor-pointer group"
            id="scopy-logo-nav"
          >
            <Logo size={42} />
            <div className="flex flex-col">
              <span className="text-2xl font-black tracking-tight text-white group-hover:text-amber-400 transition-colors">
                SCOPY
              </span>
              <span className="text-[9px] font-black tracking-widest text-[#D4AF37] uppercase leading-none mt-0.5 font-mono">
                SECURITY & LEISURE
              </span>
            </div>
          </div>

          {/* View Toggles & Status block */}
          <div className="flex items-center gap-4 flex-wrap sm:flex-nowrap">
            <nav className="flex space-x-1 bg-slate-950 p-1 rounded-2xl border border-slate-800">
              <button
                onClick={() => setCurrentView("scheduler")}
                className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer ${
                  currentView === "scheduler"
                    ? "bg-slate-900 text-white shadow-lg border border-slate-850 font-bold"
                    : "text-slate-400 hover:text-white"
                }`}
                id="nav-to-scheduler"
              >
                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                <span>Enterprise Scheduler</span>
              </button>

              <button
                onClick={() => setCurrentView("admin")}
                className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer ${
                  currentView === "admin"
                    ? "bg-slate-900 text-white shadow-lg border border-slate-850 font-bold"
                    : "text-slate-400 hover:text-white"
                }`}
                id="nav-to-admin"
              >
                <Settings className="w-3.5 h-3.5 text-amber-400" />
                <span>Partner Portal</span>
                {isAdminAuthenticated && (
                  <span className="w-2 h-2 bg-amber-400 rounded-full inline-block animate-pulse" />
                )}
              </button>
            </nav>
            
            <div className="hidden md:flex items-center gap-2">
              <div className="flex -space-x-1.5">
                <div className="w-7 h-7 rounded-full bg-slate-900 border border-amber-500/30 flex items-center justify-center text-[10px] font-bold text-amber-400" title="Sentinel Paradise Security & Leisure">SP</div>
                <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-300" title="Sentinel Academy private training wing">SA</div>
              </div>
            </div>
          </div>
        </header>
      </div>

      {/* Main View Area */}
      <main className="flex-grow">
        {currentView === "scheduler" ? (
          <ClientScheduler />
        ) : (
          <OwnerPortal />
        )}
      </main>

      {/* Humble Elegant Footer */}
      <footer className="border-t border-slate-900 bg-slate-950 py-8 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row justify-between items-center text-xs text-slate-500 gap-4">
          <div className="flex items-center space-x-1">
            <span className="font-semibold text-slate-400 tracking-wider">S C O P Y</span>
            <span>&copy; {new Date().getFullYear()}</span>
            <span>&middot;</span>
            <span className="text-amber-500/80">Sentinel Paradise Security & Leisure</span>
          </div>

          <div className="flex items-center space-x-4">
            <a href="https://sentinelparadise.ai" className="hover:text-amber-400 transition-colors text-amber-500" target="_blank" rel="noreferrer">
              SentinelParadise.ai
            </a>
            <span>&middot;</span>
            <span className="flex items-center space-x-1 select-none">
              <Compass className="w-3.5 h-3.5 text-amber-500" />
              <span>Sentinel Academy Private Leadership Wing</span>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
