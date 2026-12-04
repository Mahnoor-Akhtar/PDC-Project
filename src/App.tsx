import React, { useEffect } from 'react';
import { ArchitectureView } from './components/ArchitectureView';
import { ArenaView } from './components/ArenaView';
import { CosmicBackground } from './components/CosmicBackground';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeView } from './components/HomeView';
import { Navbar, NAV_ITEMS } from './components/Navbar';
import { ProblemView } from './components/ProblemView';
import { ProfileModal } from './components/ProfileModal';
import { ResultsView } from './components/ResultsView';
import { SimulatorView } from './components/SimulatorView';
import { useSystemStore } from './store/useSystemStore';
import './App.css';

export const App: React.FC = () => {
  const activeTab = useSystemStore((s) => s.activeTab);
  const setActiveTab = useSystemStore((s) => s.setActiveTab);
  const setProfileOpen = useSystemStore((s) => s.setProfileOpen);
  const systemInfo = useSystemStore((s) => s.systemInfo);
  const runSystemDetection = useSystemStore((s) => s.runSystemDetection);

  // Ensure systemInfo is populated even when user opens directly on a secondary tab
  useEffect(() => {
    if (!systemInfo) {
      runSystemDetection();
    }
  }, [systemInfo, runSystemDetection]);

  // Keyboard shortcuts 1-6 switch tabs (ignoring when typing inside an input/textarea/select)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          if (event.key === 'Escape') {
            setProfileOpen(false);
          }
          return;
        }
      }

      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (event.key === 'Escape') {
        setProfileOpen(false);
        return;
      }

      const idx = Number(event.key) - 1;
      if (Number.isInteger(idx) && idx >= 0 && idx < NAV_ITEMS.length) {
        setActiveTab(NAV_ITEMS[idx].id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setActiveTab, setProfileOpen]);

  const renderScreen = () => {
    switch (activeTab) {
      case 'problem':
        return <ProblemView />;
      case 'architecture':
        return <ArchitectureView />;
      case 'simulator':
        return <SimulatorView />;
      case 'arena':
        return <ArenaView />;
      case 'results':
        return <ResultsView />;
      case 'home':
      default:
        return <HomeView />;
    }
  };

  return (
    <div className="app-shell">
      <CosmicBackground showTopCrystals={activeTab !== 'home'} />

      <Navbar />

      <main className="app-main">
        <ErrorBoundary screenName={activeTab}>{renderScreen()}</ErrorBoundary>
      </main>

      <ProfileModal />
    </div>
  );
};

export default App;
