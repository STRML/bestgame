import React, { useEffect, useState } from 'react';
import { useGameStore } from './state/useGameStore';
import { EmpireView } from './ui/EmpireView';
import { InspectorDrawer } from './ui/InspectorDrawer';
import { MapWorkspace } from './ui/MapWorkspace';
import { Modals } from './ui/Modals';
import { NavRail } from './ui/NavRail';
import { ReportsView } from './ui/ReportsView';
import { TechView } from './ui/TechView';
import { ToastFeed } from './ui/ToastFeed';
import { TopBar } from './ui/TopBar';
import { VillageView } from './ui/VillageView';

export function App() {
  const { activeView, selectedTile, importJson } = useGameStore();
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [dragOverJson, setDragOverJson] = useState(false);

  useEffect(() => {
    if (selectedTile === null) {
      setMobileInspectorOpen(false);
    }
  }, [selectedTile]);

  const handleOpenMobileInspector = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 900) {
      setMobileInspectorOpen(true);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setDragOverJson(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target) {
      setDragOverJson(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOverJson(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        importJson(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="h-[100dvh] w-full flex flex-col overflow-hidden bg-[#0c1016] text-[#ece5d6] relative"
    >
      <TopBar />

      <div className="flex-1 min-h-0 flex flex-col min-[900px]:flex-row overflow-hidden">
        <NavRail />

        <main className="flex-1 min-w-0 min-h-0 flex overflow-hidden">
          {activeView === 'map' && (
            <>
              <MapWorkspace
                onOpenMobileInspector={handleOpenMobileInspector}
              />
              <InspectorDrawer
                mobileOpen={mobileInspectorOpen}
                onCloseMobile={() => setMobileInspectorOpen(false)}
              />
            </>
          )}
          {activeView === 'village' && <VillageView />}
          {activeView === 'reports' && <ReportsView />}
          {activeView === 'tech' && <TechView />}
          {activeView === 'empire' && <EmpireView />}
        </main>
      </div>

      {dragOverJson && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#0c1016]/85 border-2 border-dashed border-[#d49a35]">
          <div className="rounded-[8px] border border-[rgba(212,154,53,0.5)] bg-[#131923] px-6 py-4 text-sm font-semibold text-[#ece5d6] shadow-2xl">
            Drop Campaign JSON Snapshot to Import
          </div>
        </div>
      )}

      <Modals />
      <ToastFeed />
    </div>
  );
}

export default App;
