import React, {useEffect, useState} from 'react';
import {
  Database,
  FolderKanban,
  Lock,
  Settings,
  Sun,
  Users,
} from 'lucide-react';
import {
  Customer,
  EquipmentLibrary,
  ProjectStatus,
  SolarProject,
} from './types/solar';
import {DEFAULT_EQUIPMENT_LIBRARY} from './data/defaultEquipment';
import {
  createSampleData,
  CurrencyMigrationSummary,
  exportFullBackupJson,
  exportLegacyUsdBackupJson,
  exportProjectsCsv,
  FullBackupPayload,
  loadWorkspaceData,
  migrateWorkspaceToPkr,
  saveCustomers,
  saveEquipment,
  saveProjects,
} from './utils/storage';
import {
  ExchangeRateConfig,
  getExchangeRateConfig,
  saveUsdToPkrRate,
} from './utils/currency';
import {hasConfiguredPin} from './utils/pinSecurity';
import {downloadVerifiedSourceZip} from './utils/downloadZip';
import {DashboardView} from './components/DashboardView';
import {CustomersView} from './components/CustomersView';
import {EquipmentLibraryView} from './components/EquipmentLibraryView';
import {SettingsView} from './components/SettingsView';
import {NewProjectModal} from './components/NewProjectModal';
import {DesignStudio} from './components/DesignStudio';
import {PinLockScreen} from './components/PinLockScreen';

type NavView = 'projects' | 'customers' | 'equipment' | 'settings';

export default function App() {
  const [projects, setProjects] = useState<SolarProject[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [equipment, setEquipment] = useState<EquipmentLibrary>(DEFAULT_EQUIPMENT_LIBRARY);
  const [loaded, setLoaded] = useState(false);

  const [navView, setNavView] = useState<NavView>('projects');
  const [openProjectId, setOpenProjectId] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [migrationBanner, setMigrationBanner] = useState<CurrencyMigrationSummary | null>(null);
  const [exchangeRateConfig, setExchangeRateConfig] = useState<ExchangeRateConfig>(() =>
    getExchangeRateConfig()
  );

  // Mandatory PIN lock state (always starts locked in memory on every visit/reload)
  const [authMode, setAuthMode] = useState<'setup' | 'unlock' | 'unlocked'>(() =>
    hasConfiguredPin() ? 'unlock' : 'setup'
  );

  // Load workspace records only after the user unlocks with their PIN
  useEffect(() => {
    if (authMode !== 'unlocked') return;
    const data = loadWorkspaceData();
    setProjects(data.projects);
    setCustomers(data.customers);
    setEquipment(data.equipment);
    if (data.migrationNotice?.migrated) {
      setMigrationBanner(data.migrationNotice);
    }
    setLoaded(true);
  }, [authMode]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const persistProjects = (next: SolarProject[]) => {
    setProjects(next);
    if (!saveProjects(next)) {
      showToast('Warning: browser storage is full — export a JSON backup.');
    }
  };

  const persistCustomers = (next: Customer[]) => {
    setCustomers(next);
    if (!saveCustomers(next)) {
      showToast('Warning: could not save customers to browser storage.');
    }
  };

  const persistEquipment = (next: EquipmentLibrary) => {
    setEquipment(next);
    if (!saveEquipment(next)) {
      showToast('Warning: could not save equipment library to browser storage.');
    }
  };

  const handleCreateProject = (project: SolarProject) => {
    const next = [project, ...projects];
    persistProjects(next);
    setShowNewModal(false);
    setOpenProjectId(project.id);
    showToast(`Created "${project.name}"`);
  };

  const handleSaveProject = (
    updated: SolarProject,
    pushHistory: boolean = false,
    actionNote?: string
  ) => {
    const now = new Date().toISOString();
    const withMeta: SolarProject = {
      ...updated,
      updatedAt: now,
      history:
        pushHistory && actionNote
          ? [
              {
                id: `h-${Date.now()}`,
                timestamp: now,
                action: actionNote,
                details: `${updated.panels.length} panels · ${(updated.panels.reduce((s, p) => s + p.wattageW, 0) / 1000).toFixed(1)} kWp`,
              },
              ...updated.history.slice(0, 29),
            ]
          : updated.history,
    };
    persistProjects(projects.map((p) => (p.id === withMeta.id ? withMeta : p)));
  };

  const handleDuplicateProject = (id: string) => {
    const orig = projects.find((p) => p.id === id);
    if (!orig) return;
    const now = new Date().toISOString();
    const copy: SolarProject = {
      ...structuredClone(orig),
      id: `proj-${Date.now()}`,
      name: `${orig.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
      history: [
        {id: `h-${Date.now()}`, timestamp: now, action: 'Duplicated project', details: `Copied from ${orig.name}`},
      ],
    };
    persistProjects([copy, ...projects]);
    showToast('Project duplicated');
  };

  const handleDeleteProject = (id: string) => {
    persistProjects(projects.filter((p) => p.id !== id));
    if (openProjectId === id) setOpenProjectId(null);
    showToast('Project deleted');
  };

  const handleToggleFavorite = (id: string) => {
    persistProjects(projects.map((p) => (p.id === id ? {...p, favorite: !p.favorite} : p)));
  };

  const handleUpdateStatus = (id: string, status: ProjectStatus) => {
    persistProjects(projects.map((p) => (p.id === id ? {...p, status, updatedAt: new Date().toISOString()} : p)));
  };

  const handleSaveCustomer = (customer: Customer) => {
    const exists = customers.some((c) => c.id === customer.id);
    const next = exists
      ? customers.map((c) => (c.id === customer.id ? customer : c))
      : [customer, ...customers];
    persistCustomers(next);
    showToast(exists ? 'Customer updated' : 'Customer added');
  };

  const handleDeleteCustomer = (id: string) => {
    persistCustomers(customers.filter((c) => c.id !== id));
    showToast('Customer removed');
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<FullBackupPayload>;
      const validEquipment =
        parsed.equipment &&
        Array.isArray(parsed.equipment.panels) &&
        parsed.equipment.panels.length > 0 &&
        Array.isArray(parsed.equipment.inverters) &&
        Array.isArray(parsed.equipment.cables) &&
        Array.isArray(parsed.equipment.accessories);
      const validProjects =
        Array.isArray(parsed.projects) &&
        parsed.projects.every(
          (p) =>
            p &&
            typeof p.id === 'string' &&
            typeof p.name === 'string' &&
            p.center &&
            typeof p.center.lat === 'number' &&
            typeof p.center.lng === 'number' &&
            Array.isArray(p.roofs) &&
            Array.isArray(p.panels)
        );
      if (!validProjects || !Array.isArray(parsed.customers) || !validEquipment) {
        showToast('Invalid backup file format.');
        return;
      }
      const activeRate = exchangeRateConfig.usdToPkrRate;
      const migratedData = migrateWorkspaceToPkr(
        parsed.projects as unknown[],
        parsed.equipment,
        activeRate
      );
      persistProjects(migratedData.projects);
      persistCustomers(parsed.customers);
      persistEquipment(migratedData.equipment);
      setOpenProjectId(null);
      if (migratedData.summary.migrated) {
        setMigrationBanner(migratedData.summary);
        showToast(
          `Restored & converted legacy USD prices to PKR (1 USD = ${activeRate} PKR).`
        );
      } else {
        showToast(`Restored ${migratedData.projects.length} projects & ${parsed.customers.length} customers.`);
      }
    } catch {
      showToast('Failed to read backup JSON file.');
    }
  };

  const handleResetWorkspace = () => {
    const sample = createSampleData();
    persistProjects(sample.projects);
    persistCustomers(sample.customers);
    persistEquipment(sample.equipment);
    setOpenProjectId(null);
    showToast('Workspace reset to default commercial sample projects.');
  };

  const handleUpdateExchangeRate = (newRate: number): {ok: boolean; error?: string} => {
    const saved = saveUsdToPkrRate(newRate);
    if (!saved.ok || !saved.config) {
      return {ok: false, error: saved.error};
    }
    setExchangeRateConfig(saved.config);
    showToast(`Exchange rate updated: 1 USD = ${saved.config.usdToPkrRate} PKR`);
    return {ok: true};
  };

  const handleLockNow = () => {
    setOpenProjectId(null);
    setShowNewModal(false);
    setProjects([]);
    setCustomers([]);
    setEquipment(DEFAULT_EQUIPMENT_LIBRARY);
    setLoaded(false);
    setAuthMode(hasConfiguredPin() ? 'unlock' : 'setup');
  };

  if (authMode === 'setup' || authMode === 'unlock') {
    return (
      <PinLockScreen
        mode={authMode}
        onAuthenticated={(notice) => {
          setAuthMode('unlocked');
          if (notice) showToast(notice);
        }}
        onResetComplete={() => {
          setOpenProjectId(null);
          setShowNewModal(false);
          setProjects([]);
          setCustomers([]);
          setEquipment(DEFAULT_EQUIPMENT_LIBRARY);
          setLoaded(false);
          setAuthMode('setup');
          showToast('Access reset complete. Please create a new 6-digit PIN.');
        }}
      />
    );
  }

  if (!loaded) return null;

  const activeProject = projects.find((p) => p.id === openProjectId) ?? null;

  // Full-bleed Solar Design Studio mode when a project is opened
  if (activeProject) {
    const cust = customers.find((c) => c.id === activeProject.customerId);
    return (
      <div className="h-screen w-screen overflow-hidden flex flex-col">
        <DesignStudio
          project={activeProject}
          customer={cust}
          equipment={equipment}
          onSaveProject={handleSaveProject}
          onBackToProjects={() => setOpenProjectId(null)}
          onLockNow={handleLockNow}
        />
        {toast && (
          <div className="fixed bottom-4 right-4 z-[1000] bg-slate-900 text-white px-4 py-2 rounded-md shadow-lg text-xs font-medium">
            {toast}
          </div>
        )}
      </div>
    );
  }

  // Primary Dashboard Shell (inspired by HelioScope left sidebar layout)
  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#f4f6f8]">
      {/* Left Navigation Sidebar */}
      <aside className="w-[230px] bg-white border-r border-slate-200 flex flex-col shrink-0">
        <div className="h-14 px-4 border-b border-slate-200 flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-md bg-amber-600 text-white flex items-center justify-center shrink-0">
            <Sun className="w-4.5 h-4.5" />
          </div>
          <span className="text-[12.5px] font-bold leading-tight tracking-tight text-slate-900">
            Shahid Electrical Solar Energy
          </span>
        </div>

        <nav className="flex-1 p-2.5 space-y-1">
          {([
            {id: 'projects', label: 'All Projects', icon: FolderKanban},
            {id: 'customers', label: 'Customers', icon: Users},
            {id: 'equipment', label: 'Equipment Library', icon: Database},
            {id: 'settings', label: 'Settings & Hosting', icon: Settings},
          ] as const).map(({id, label, icon: Icon}) => (
            <button
              key={id}
              onClick={() => setNavView(id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                navView === id
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {label}
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-200 text-[11px] text-slate-500 space-y-2">
          <button
            onClick={handleLockNow}
            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5 text-amber-700" />
            Lock Now
          </button>
          <button
            onClick={async () => {
              showToast('Preparing verified ZIP...');
              const result = await downloadVerifiedSourceZip();
              showToast(result.message);
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md transition-colors whitespace-nowrap"
          >
            Download Source ZIP
          </button>
          <div>
            <div className="font-medium text-slate-700">Local Browser Storage</div>
            <div>PIN-protected · Free static edition</div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {migrationBanner && (
          <div className="bg-amber-50 border-b border-amber-300 px-4 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span>
              <strong>Currency Updated to PKR:</strong> Converted legacy USD values at{' '}
              <strong>1 USD = {migrationBanner.rate} PKR</strong> ({migrationBanner.convertedProjects} projects,{' '}
              {migrationBanner.convertedPanels +
                migrationBanner.convertedInverters +
                migrationBanner.convertedCables +
                migrationBanner.convertedAccessories}{' '}
              equipment items). Customer records and engineering specs were preserved unchanged.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {migrationBanner.backupSaved && (
                <button
                  type="button"
                  onClick={() => {
                    const ok = exportLegacyUsdBackupJson();
                    showToast(
                      ok
                        ? 'Downloaded original pre-migration USD backup.'
                        : 'Original USD backup not found.'
                    );
                  }}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-amber-400 text-amber-900 rounded hover:bg-amber-100"
                >
                  Download Original USD Backup
                </button>
              )}
              <button
                type="button"
                onClick={() => setMigrationBanner(null)}
                className="px-2 py-1 text-[11px] font-semibold underline hover:text-amber-700"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
        {navView === 'projects' && (
          <DashboardView
            projects={projects}
            customers={customers}
            onOpenProject={(id) => setOpenProjectId(id)}
            onNewProject={() => setShowNewModal(true)}
            onToggleFavorite={handleToggleFavorite}
            onDuplicateProject={handleDuplicateProject}
            onDeleteProject={handleDeleteProject}
            onUpdateStatus={handleUpdateStatus}
            onExportBackup={() => {
              exportFullBackupJson(projects, customers, equipment);
              showToast('Downloaded JSON backup');
            }}
            onImportBackup={handleImportBackup}
            onExportCsv={() => {
              exportProjectsCsv(projects, customers);
              showToast('Exported projects CSV');
            }}
          />
        )}

        {navView === 'customers' && (
          <CustomersView
            customers={customers}
            projects={projects}
            onSaveCustomer={handleSaveCustomer}
            onDeleteCustomer={handleDeleteCustomer}
          />
        )}

        {navView === 'equipment' && (
          <EquipmentLibraryView
            library={equipment}
            usdToPkrRate={exchangeRateConfig.usdToPkrRate}
            onUpdateLibrary={(next) => {
              persistEquipment(next);
              showToast('Equipment library updated');
            }}
            onResetDefaults={() => {
              persistEquipment(structuredClone(DEFAULT_EQUIPMENT_LIBRARY));
              showToast('Restored default equipment library');
            }}
          />
        )}

        {navView === 'settings' && (
          <SettingsView
            exchangeRateConfig={exchangeRateConfig}
            onUpdateExchangeRate={handleUpdateExchangeRate}
            onExportBackup={() => {
              exportFullBackupJson(projects, customers, equipment);
              showToast('Downloaded JSON backup');
            }}
            onImportBackup={handleImportBackup}
            onResetWorkspace={handleResetWorkspace}
            onLockNow={handleLockNow}
            onPinNotice={showToast}
          />
        )}
      </div>

      {showNewModal && (
        <NewProjectModal
          customers={customers}
          equipment={equipment}
          usdToPkrRate={exchangeRateConfig.usdToPkrRate}
          onClose={() => setShowNewModal(false)}
          onCreate={handleCreateProject}
        />
      )}

      {toast && (
        <div className="fixed bottom-4 right-4 z-[1000] bg-slate-900 text-white px-4 py-2 rounded-md shadow-lg text-xs font-medium">
          {toast}
        </div>
      )}
    </div>
  );
}
