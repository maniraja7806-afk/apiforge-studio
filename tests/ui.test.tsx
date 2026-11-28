import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../src/App';
import { useAppStore } from '../src/stores/useAppStore';
import { tauriApi } from '../src/services/tauri';

describe('APIForge Studio UI Integration', () => {
  beforeEach(() => {
    useAppStore.setState({
      initialized: false,
      loadingError: null,
      sidebarSection: 'collections',
      protocolMode: 'http',
      history: [],
      collections: [],
      folders: [],
      requests: [],
      environments: [],
      variables: [],
      consoleLogs: [],
      consoleOpen: false,
    });
  });

  it('renders main workspace, executes HTTP call via bridge, logs to console, and records history', async () => {
    const execSpy = vi.spyOn(tauriApi, 'executeHttpRequest').mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: [
        { id: 'h1', key: 'content-type', value: 'application/json', description: '', enabled: true },
      ],
      cookies: [],
      bodyText: '{"message":"hello from test server","count":3}',
      bodyBase64: null,
      isBinary: false,
      contentType: 'application/json',
      sizeBytes: 44,
      timing: { dnsMs: 1, tcpMs: 2, ttfbMs: 10, downloadMs: 2, totalMs: 15 },
      redirects: [],
      resolvedUrl: 'http://127.0.0.1:4010/health',
      remoteAddr: '127.0.0.1:4010',
      tlsInfo: null,
      error: null,
      errorKind: null,
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('APIForge')).toBeInTheDocument();
    });

    const urlInput = screen.getByLabelText('Request URL');
    fireEvent.change(urlInput, { target: { value: 'http://127.0.0.1:4010/health' } });

    const sendBtn = screen.getByRole('button', { name: /send/i });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(execSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/200 OK/)).toBeInTheDocument();
      expect(screen.getByText(/"hello from test server"/)).toBeInTheDocument();
    });

    // Check History view shows recorded call
    fireEvent.click(screen.getByTitle('History'));
    expect(screen.getByText('Request History')).toBeInTheDocument();
    expect(screen.getByText('http://127.0.0.1:4010/health')).toBeInTheDocument();

    execSpy.mockRestore();
  });

  it('supports creating collections, environments, utilities, and keyboard shortcuts', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('APIForge')).toBeInTheDocument());

    // Create a collection from sidebar
    fireEvent.click(screen.getByText('+ Collection'));
    const colInput = screen.getByPlaceholderText('Collection name');
    fireEvent.change(colInput, { target: { value: 'Payments API' } });
    fireEvent.submit(colInput.closest('form')!);

    await waitFor(() => {
      expect(screen.getByText('Payments API')).toBeInTheDocument();
    });

    // Switch to Environments & create one
    fireEvent.click(screen.getByTitle('Environments'));
    expect(screen.getByText('Environments & Variables Manager')).toBeInTheDocument();
    fireEvent.click(screen.getByText('+ Development'));
    await waitFor(() => {
      expect(screen.getByText('Development')).toBeInTheDocument();
    });

    // Switch to Utilities & run JSON->TS
    fireEvent.click(screen.getByTitle('Utilities'));
    fireEvent.click(screen.getByText('JSON to TypeScript'));
    fireEvent.click(screen.getByText('Generate TypeScript Interfaces'));
    expect(screen.getByDisplayValue(/export interface ApiResponse/)).toBeInTheDocument();

    // Switch to Mock Servers, Test Suites, Docs, Settings
    fireEvent.click(screen.getByTitle('Mock Servers'));
    expect(screen.getByText('Local Mock API Servers')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Test Suites'));
    expect(screen.getByText('Collection Test Runner')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Docs'));
    expect(screen.getByText('API Documentation & OpenAPI')).toBeInTheDocument();

    fireEvent.click(screen.getAllByTitle('Settings')[0]);
    expect(screen.getByText('Application Settings')).toBeInTheDocument();

    // Test keyboard shortcut Ctrl+N opens new tab
    const initialTabs = useAppStore.getState().tabs.length;
    fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
    expect(useAppStore.getState().tabs.length).toBe(initialTabs + 1);
  });
});
