import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAppStore } from './stores/useAppStore';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { TopToolbar } from './app/TopToolbar';
import { LeftSidebar } from './app/LeftSidebar';
import { BottomConsole } from './app/BottomConsole';
import { RequestBuilder } from './features/request-builder/RequestBuilder';
import { EnvironmentsPanel } from './features/environments/EnvironmentsPanel';
import { HistoryPanel } from './features/history/HistoryPanel';
import { MockServerPanel } from './features/mock-server/MockServerPanel';
import { TestRunnerPanel } from './features/test-runner/TestRunnerPanel';
import { DocumentationPanel } from './features/documentation/DocumentationPanel';
import { UtilitiesPanel } from './features/utilities/UtilitiesPanel';
import { SettingsPanel } from './features/settings/SettingsPanel';
import { WebSocketPanel } from './features/websocket/WebSocketPanel';
import { GraphQLPanel } from './features/graphql/GraphQLPanel';
import { SsePanel } from './features/sse/SsePanel';
import { ImportExportModals } from './components/ImportExportModals';

export const App: React.FC = () => {
  const { initialized, loadingError, initApp, sidebarSection, protocolMode } = useAppStore();

  useKeyboardShortcuts();

  useEffect(() => {
    void initApp();
  }, [initApp]);

  if (!initialized) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-forge-bg text-forge-text">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
        <div className="text-sm font-medium">Loading APIForge Studio...</div>
      </div>
    );
  }

  if (loadingError) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-forge-bg p-6 text-center text-red-400">
        <div className="text-base font-semibold">Failed to initialize workspace storage</div>
        <pre className="max-w-lg rounded border border-red-500/30 bg-red-500/10 p-3 text-xs">
          {loadingError}
        </pre>
      </div>
    );
  }

  const renderMainContent = () => {
    if (sidebarSection === 'environments') return <EnvironmentsPanel initialTab="environments" />;
    if (sidebarSection === 'variables') return <EnvironmentsPanel initialTab="variables" />;
    if (sidebarSection === 'history') return <HistoryPanel />;
    if (sidebarSection === 'mock-servers') return <MockServerPanel />;
    if (sidebarSection === 'test-suites') return <TestRunnerPanel />;
    if (sidebarSection === 'documentation') return <DocumentationPanel />;
    if (sidebarSection === 'utilities') return <UtilitiesPanel />;
    if (sidebarSection === 'settings') return <SettingsPanel />;

    if (protocolMode === 'websocket') return <WebSocketPanel />;
    if (protocolMode === 'graphql') return <GraphQLPanel />;
    if (protocolMode === 'sse') return <SsePanel />;
    return <RequestBuilder />;
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-forge-bg text-forge-text">
      <TopToolbar />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <LeftSidebar />
        <main className="min-w-0 flex-1 overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${sidebarSection}-${protocolMode}`}
              initial={{ opacity: 0.85 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.12 }}
              className="h-full w-full overflow-hidden"
            >
              {renderMainContent()}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <BottomConsole />
      <ImportExportModals />
    </div>
  );
};

export default App;
