import React, {useMemo, useState} from 'react';
import {
  Copy,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import {Customer, ProjectStatus, SolarProject} from '../types/solar';

interface DashboardViewProps {
  projects: SolarProject[];
  customers: Customer[];
  onOpenProject: (projectId: string) => void;
  onNewProject: () => void;
  onToggleFavorite: (projectId: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onUpdateStatus: (projectId: string, status: ProjectStatus) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onExportCsv: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  projects,
  customers,
  onOpenProject,
  onNewProject,
  onToggleFavorite,
  onDuplicateProject,
  onDeleteProject,
  onUpdateStatus,
  onExportBackup,
  onImportBackup,
  onExportCsv,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ProjectStatus | 'Favorites'>('All');
  const [sortBy, setSortBy] = useState<'updated' | 'name' | 'capacity'>('updated');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const totalProjects = projects.length;
    const activeProjects = projects.filter((p) => p.status === 'Active').length;
    const completedProjects = projects.filter((p) => p.status === 'Completed').length;
    const totalDcKwp = projects.reduce(
      (sum, p) => sum + p.panels.reduce((ps, pn) => ps + pn.wattageW, 0) / 1000,
      0
    );
    const totalPanels = projects.reduce((sum, p) => sum + p.panels.length, 0);
    return {totalProjects, activeProjects, completedProjects, totalDcKwp, totalPanels};
  }, [projects]);

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects
      .filter((p) => {
        if (statusFilter === 'Favorites') return p.favorite;
        if (statusFilter !== 'All' && p.status !== statusFilter) return false;
        if (!q) return true;
        const cust = customerMap.get(p.customerId);
        return (
          p.name.toLowerCase().includes(q) ||
          p.locationName.toLowerCase().includes(q) ||
          p.buildingType.toLowerCase().includes(q) ||
          (cust?.companyName.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'capacity') {
          const capA = a.panels.reduce((s, pn) => s + pn.wattageW, 0);
          const capB = b.panels.reduce((s, pn) => s + pn.wattageW, 0);
          return capB - capA;
        }
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [projects, search, statusFilter, sortBy, customerMap]);

  const recentHistory = useMemo(() => {
    return projects
      .flatMap((p) =>
        p.history.map((h) => ({
          ...h,
          projectId: p.id,
          projectName: p.name,
        }))
      )
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 6);
  }, [projects]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportBackup(file);
      e.target.value = '';
    }
  };

  return (
    <div className="flex-1 overflow-y-auto eng-scroll bg-[#f4f6f8] p-6 lg:p-8">
      <div className="max-w-[1320px] mx-auto space-y-6">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Shahid Electrical Solar Energy
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Projects dashboard · Commercial and industrial rooftop solar designs stored locally in your browser.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" />
              Import JSON
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            <button
              onClick={onExportBackup}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Backup JSON
            </button>
            <button
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              onClick={onNewProject}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md transition-colors whitespace-nowrap shrink-0 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              New Project
            </button>
          </div>
        </div>

        {/* KPI Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">Total Projects</div>
            <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {metrics.totalProjects}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              {customers.length} customers
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">Active Projects</div>
            <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {metrics.activeProjects}
            </div>
            <div className="mt-1 text-xs text-amber-700 font-medium">
              In design & review
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">Completed Projects</div>
            <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {metrics.completedProjects}
            </div>
            <div className="mt-1 text-xs text-emerald-700 font-medium">
              Ready for proposal
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">Total Designed Capacity</div>
            <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {metrics.totalDcKwp >= 1000
                ? `${(metrics.totalDcKwp / 1000).toFixed(2)} MWp`
                : `${metrics.totalDcKwp.toFixed(1)} kWp`}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              {metrics.totalPanels.toLocaleString()} total panels
            </div>
          </div>
        </div>

        {/* Search + Filter Controls */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div className="flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-md">
              {(['All', 'Active', 'Completed', 'Draft', 'Favorites'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search projects, customer, site..."
                  className="pl-8 pr-3 py-1.5 w-64 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'updated' | 'name' | 'capacity')}
                aria-label="Sort projects"
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              >
                <option value="updated">Sort: Last Updated</option>
                <option value="capacity">Sort: Capacity (High-Low)</option>
                <option value="name">Sort: Project Name</option>
              </select>
            </div>
          </div>

          {/* High-Density Projects Table */}
          {filteredProjects.length === 0 ? (
            <div className="py-16 px-6 text-center">
              <p className="text-sm font-medium text-slate-800">No projects match your filter</p>
              <p className="text-xs text-slate-500 mt-1">
                Create a new rooftop solar project or clear your search filter.
              </p>
              <button
                onClick={onNewProject}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md"
              >
                <Plus className="w-4 h-4" />
                Create New Project
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/40 text-[11px] font-semibold text-slate-500">
                    <th className="w-10 px-4 py-2.5 text-center">Fav</th>
                    <th className="px-3 py-2.5">Project & Site Location</th>
                    <th className="px-3 py-2.5">Customer</th>
                    <th className="px-3 py-2.5">Building Type</th>
                    <th className="px-3 py-2.5 text-right">DC Capacity</th>
                    <th className="px-3 py-2.5 text-right">Panels</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Updated</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredProjects.map((project) => {
                    const cust = customerMap.get(project.customerId);
                    const dcKw = project.panels.reduce((s, pn) => s + pn.wattageW, 0) / 1000;
                    const updatedStr = new Date(project.updatedAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    });

                    return (
                      <tr
                        key={project.id}
                        className="hover:bg-amber-50/40 transition-colors group"
                      >
                        <td className="px-4 py-3 text-center">
                          <button
                            onClick={() => onToggleFavorite(project.id)}
                            aria-label={project.favorite ? 'Remove favorite' : 'Mark favorite'}
                            className="p-1 text-slate-300 hover:text-amber-500 transition-colors"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                project.favorite ? 'fill-amber-500 text-amber-500' : ''
                              }`}
                            />
                          </button>
                        </td>
                        <td className="px-3 py-3">
                          <button
                            onClick={() => onOpenProject(project.id)}
                            className="text-left focus-visible:outline-none focus-visible:underline"
                          >
                            <div className="font-semibold text-slate-900 group-hover:text-amber-700 transition-colors">
                              {project.name}
                            </div>
                            <div className="text-xs text-slate-500 truncate max-w-[280px]">
                              {project.locationName}
                            </div>
                          </button>
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-700">
                          {cust?.companyName ?? 'Unassigned'}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600">
                          {project.buildingType}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {dcKw.toFixed(1)} kWp
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {project.panels.length.toLocaleString()}
                        </td>
                        <td className="px-3 py-3">
                          <select
                            value={project.status}
                            onChange={(e) =>
                              onUpdateStatus(project.id, e.target.value as ProjectStatus)
                            }
                            aria-label="Project status"
                            className={`text-xs font-medium bg-transparent border-0 p-0 cursor-pointer focus:outline-none focus:ring-1 focus:ring-amber-500 rounded ${
                              project.status === 'Completed'
                                ? 'text-emerald-700'
                                : project.status === 'Active'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            <option value="Active">Active</option>
                            <option value="Draft">Draft</option>
                            <option value="Completed">Completed</option>
                            <option value="Archived">Archived</option>
                          </select>
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {updatedStr}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => onOpenProject(project.id)}
                              title="Open in Designer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded transition-colors whitespace-nowrap"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              Open
                            </button>
                            <button
                              onClick={() => onDuplicateProject(project.id)}
                              title="Duplicate Project"
                              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {confirmDeleteId === project.id ? (
                              <button
                                onClick={() => {
                                  onDeleteProject(project.id);
                                  setConfirmDeleteId(null);
                                }}
                                onBlur={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded hover:bg-red-700"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                onClick={() => setConfirmDeleteId(project.id)}
                                title="Delete Project"
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Project History */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Recent Project History</h2>
            <span className="text-xs text-slate-500">Latest workspace actions</span>
          </div>
          {recentHistory.length === 0 ? (
            <p className="text-xs text-slate-500">No history recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentHistory.map((h) => (
                <div
                  key={h.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      onClick={() => onOpenProject(h.projectId)}
                      className="font-semibold text-slate-800 hover:text-amber-700 whitespace-nowrap"
                    >
                      {h.projectName}
                    </button>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-medium text-slate-700">{h.action}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-slate-500 truncate">{h.details}</span>
                  </div>
                  <span className="text-slate-400 font-mono text-[11px] tabular-nums shrink-0">
                    {new Date(h.timestamp).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
