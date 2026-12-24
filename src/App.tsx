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
  exportFullBackupJson,
  exportProjectsCsv,
  FullBackupPayload,
  getStoredPinHash,
  loadWorkspaceData,
  saveCustomers,
  saveEquipment,
  saveProjects,
  verifyPin,
} from './utils/storage';
import {downloadVerifiedSourceZip} from './utils/downloadZip';
import {DashboardView} from './components/DashboardView';
import {CustomersView} from './components/CustomersView';
import {EquipmentLibraryView} from './components/EquipmentLibraryView';
import {SettingsView} from './components/SettingsView';
import {NewProjectModal} from './components/NewProjectModal';
import {DesignStudio} from './components/DesignStudio';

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

  // Optional local PIN lock
  const [locked, setLocked] = useState<boolean>(() => Boolean(getStoredPinHash()));
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  useEffect(() => {
    const data = loadWorkspaceData();
    setProjects(data.projects);
    setCustomers(data.customers);
    setEquipment(data.equipment);
    setLoaded(true);
  }, []);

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
      persistProjects(parsed.projects as SolarProject[]);
      persistCustomers(parsed.customers);
      persistEquipment(parsed.equipment as EquipmentLibrary);
      setOpenProjectId(null);
      showToast(`Restored ${parsed.projects!.length} projects & ${parsed.customers.length} customers.`);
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

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyPin(pinInput)) {
      setLocked(false);
      setPinError('');
      setPinInput('');
    } else {
      setPinError('Incorrect PIN. Please try again.');
    }
  };

  if (!loaded) return null;

  if (locked) {
    return (
      <div className="min-h-screen bg-[#1c2127] flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="bg-white rounded-lg shadow-xl border border-slate-200 p-7 w-full max-w-sm space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-md bg-amber-600 text-white flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-bold leading-tight text-slate-900">
                Shahid Electrical Solar Energy
              </h1>
              <p className="text-xs text-slate-500">Enter your private PIN to continue</p>
            </div>
          </div>
          <input
            type="password"
            autoFocus
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="PIN"
            className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40"
          />
          {pinError && <p className="text-xs text-red-600">{pinError}</p>}
          <button
            type="submit"
            className="w-full py-2 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md"
          >
            Unlock Workspace
          </button>
        </form>
      </div>
    );
  }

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
            <div>Saved automatically · Free static edition</div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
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
            onExportBackup={() => {
              exportFullBackupJson(projects, customers, equipment);
              showToast('Downloaded JSON backup');
            }}
            onImportBackup={handleImportBackup}
            onResetWorkspace={handleResetWorkspace}
          />
        )}
      </div>

      {showNewModal && (
        <NewProjectModal
          customers={customers}
          equipment={equipment}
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
