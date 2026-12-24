import React, {useState} from 'react';
import {Edit3, Plus, Search, Trash2, X} from 'lucide-react';
import {Customer, SolarProject} from '../types/solar';

interface CustomersViewProps {
  customers: Customer[];
  projects: SolarProject[];
  onSaveCustomer: (customer: Customer) => void;
  onDeleteCustomer: (id: string) => void;
}

const emptyCustomer = (): Customer => ({
  id: `cust-${Date.now()}`,
  companyName: '',
  contactName: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  notes: '',
  createdAt: new Date().toISOString(),
});

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  projects,
  onSaveCustomer,
  onDeleteCustomer,
}) => {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Customer | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.companyName.toLowerCase().includes(q) ||
      c.contactName.toLowerCase().includes(q) ||
      c.city.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q)
    );
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.companyName.trim()) return;
    onSaveCustomer(editing);
    setEditing(null);
  };

  return (
    <div className="flex-1 overflow-y-auto eng-scroll bg-[#f4f6f8] p-6 lg:p-8">
      <div className="max-w-[1200px] mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Customer Directory
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Manage commercial accounts, facility contacts, and linked rooftop projects.
            </p>
          </div>
          <button
            onClick={() => setEditing(emptyCustomer())}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Customer
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company, contact, city..."
                className="pl-8 pr-3 py-1.5 w-72 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              />
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              {filtered.length} records
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/40 text-[11px] font-semibold text-slate-500">
                  <th className="px-4 py-2.5">Company</th>
                  <th className="px-3 py-2.5">Contact Person</th>
                  <th className="px-3 py-2.5">Email / Phone</th>
                  <th className="px-3 py-2.5">Location</th>
                  <th className="px-3 py-2.5 text-right">Projects</th>
                  <th className="px-3 py-2.5 text-right">Designed kWp</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((c) => {
                  const linked = projects.filter((p) => p.customerId === c.id);
                  const totalKwp = linked.reduce(
                    (s, p) => s + p.panels.reduce((ps, pn) => ps + pn.wattageW, 0) / 1000,
                    0
                  );
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{c.companyName}</div>
                        {c.notes && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                            {c.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-700">{c.contactName || '—'}</td>
                      <td className="px-3 py-3">
                        <div className="text-slate-700">{c.email || '—'}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{c.phone}</div>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{c.city || c.address || '—'}</td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-800">
                        {linked.length}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {totalKwp.toFixed(1)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => setEditing({...c})}
                            className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded"
                            title="Edit Customer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === c.id ? (
                            <button
                              onClick={() => {
                                onDeleteCustomer(c.id);
                                setConfirmDeleteId(null);
                              }}
                              onBlur={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteId(c.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                              title="Delete Customer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500">
                      No customers found. Click "Add Customer" to create one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-lg border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-sm font-semibold text-slate-900">
                {customers.some((c) => c.id === editing.id) ? 'Edit Customer' : 'Add Customer'}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Company Name *</label>
                <input
                  required
                  value={editing.companyName}
                  onChange={(e) => setEditing({...editing, companyName: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Contact Name</label>
                <input
                  value={editing.contactName}
                  onChange={(e) => setEditing({...editing, contactName: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Phone</label>
                <input
                  value={editing.phone}
                  onChange={(e) => setEditing({...editing, phone: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={editing.email}
                  onChange={(e) => setEditing({...editing, email: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">City / Country</label>
                <input
                  value={editing.city}
                  onChange={(e) => setEditing({...editing, city: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Site Address</label>
                <input
                  value={editing.address}
                  onChange={(e) => setEditing({...editing, address: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={editing.notes}
                  onChange={(e) => setEditing({...editing, notes: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md"
              >
                Save Customer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
