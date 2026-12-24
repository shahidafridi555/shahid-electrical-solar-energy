import React from 'react';
import {SystemElectricalSummary} from '../utils/electricalCalc';

interface SingleLineDiagramProps {
  projectName: string;
  electrical: SystemElectricalSummary;
  onBackToMap: () => void;
}

export const SingleLineDiagram: React.FC<SingleLineDiagramProps> = ({
  projectName,
  electrical,
  onBackToMap,
}) => {
  const analyses = electrical.analyses;
  const rowCount = Math.max(1, analyses.length);
  const svgH = Math.max(460, 140 + rowCount * 118);
  const svgW = 1040;
  const busX = 720;
  const gridY = Math.round(svgH / 2);

  return (
    <div className="flex-1 h-full bg-[#f8fafc] flex flex-col overflow-hidden">
      <div className="px-5 py-3 bg-white border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Single-Line Electrical Diagram — {projectName}
          </h2>
          <p className="text-xs text-slate-500">
            Generated live from inverter assignments, MPPT allocations, cable runs, and calculated breaker sizes.
          </p>
        </div>
        <button
          onClick={onBackToMap}
          className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
        >
          Back to Satellite Map
        </button>
      </div>

      <div className="flex-1 overflow-auto p-6 eng-scroll flex items-start justify-center">
        {analyses.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-10 text-center max-w-md mt-10">
            <h3 className="text-sm font-semibold text-slate-900">No Inverters Assigned</h3>
            <p className="text-xs text-slate-500 mt-1">
              Open the Electrical tab in the left sidebar and click QuickString or Add Inverter to generate the Single-Line Diagram.
            </p>
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full max-w-[1040px] bg-white border border-slate-200 rounded-lg shadow-xs"
          >
            {/* Subtle CAD Grid */}
            <defs>
              <pattern id="sld-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#f1f5f9" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width={svgW} height={svgH} fill="url(#sld-grid)" />

            {/* Title Block */}
            <text x="28" y="34" fontSize="14" fontWeight="700" fill="#0f172a">
              PV SYSTEM SINGLE-LINE DIAGRAM (SCHEMATIC)
            </text>
            <text x="28" y="52" fontSize="11" fill="#64748b" fontFamily="IBM Plex Mono, monospace">
              DC: {electrical.totalDcKw.toFixed(1)} kWp  |  AC: {electrical.totalAcKw.toFixed(1)} kW  |  DC/AC: {electrical.overallDcAcRatio.toFixed(2)}  |  Strings: {electrical.totalStrings}
            </text>

            {/* AC Main Busbar */}
            {analyses.length > 1 && (
              <line
                x1={busX}
                y1={115}
                x2={busX}
                y2={115 + (analyses.length - 1) * 118}
                stroke="#0f172a"
                strokeWidth="4"
              />
            )}

            {/* Inverter Rows */}
            {analyses.map((a, idx) => {
              const y = 115 + idx * 118;
              const strCount = a.mpptAllocations.reduce((s, m) => s + m.strings, 0);
              const statusColor =
                a.status === 'error' ? '#dc2626' : a.status === 'warning' ? '#d97706' : '#16a34a';

              return (
                <g key={a.assignmentId}>
                  {/* PV Array Box */}
                  <rect
                    x="32"
                    y={y - 34}
                    width="185"
                    height="68"
                    rx="4"
                    fill="#eff6ff"
                    stroke="#2563eb"
                    strokeWidth="1.8"
                  />
                  <text x="44" y={y - 12} fontSize="11" fontWeight="700" fill="#1e3a8a">
                    PV Array · {a.label}
                  </text>
                  <text x="44" y={y + 6} fontSize="10.5" fill="#1e40af" fontFamily="IBM Plex Mono, monospace">
                    {strCount} strings × {Math.round(a.totalAssignedModules / Math.max(1, strCount))} mods
                  </text>
                  <text x="44" y={y + 22} fontSize="10" fill="#3b82f6" fontFamily="IBM Plex Mono, monospace">
                    {a.assignedDcKw.toFixed(1)} kWp · Voc {a.vocStringMaxV.toFixed(0)}V
                  </text>

                  {/* DC Cable line */}
                  <line x1="217" y1={y} x2="365" y2={y} stroke="#b45309" strokeWidth="2.2" />
                  <text
                    x="291"
                    y={y - 10}
                    fontSize="9.5"
                    fill="#92400e"
                    textAnchor="middle"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    DC {a.dcCable?.crossSectionMm2 ?? 6} mm²
                  </text>
                  <text
                    x="291"
                    y={y + 16}
                    fontSize="9"
                    fill="#64748b"
                    textAnchor="middle"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    ΔV {a.dcVoltageDropPct.toFixed(2)}%
                  </text>

                  {/* DC Isolator / SPD Symbol */}
                  <rect x="275" y={y - 7} width="32" height="14" rx="2" fill="#fff" stroke="#b45309" strokeWidth="1.3" />
                  <text x="291" y={y + 3} fontSize="7.5" fontWeight="700" fill="#b45309" textAnchor="middle">
                    DC SW
                  </text>

                  {/* Inverter Box */}
                  <rect
                    x="365"
                    y={y - 38}
                    width="185"
                    height="76"
                    rx="4"
                    fill="#ffffff"
                    stroke={statusColor}
                    strokeWidth="2"
                  />
                  {/* Diagonal DC/AC divider */}
                  <line x1="365" y1={y + 38} x2="395" y2={y - 38} stroke="#e2e8f0" strokeWidth="1" />
                  <text x="404" y={y - 15} fontSize="11" fontWeight="700" fill="#0f172a">
                    {a.label}: {a.inverter.brand}
                  </text>
                  <text x="404" y={y + 2} fontSize="10" fill="#334155" fontFamily="IBM Plex Mono, monospace">
                    {a.inverter.ratedAcPowerKw} kW · {a.inverter.mpptCount} MPPT
                  </text>
                  <text x="404" y={y + 17} fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Mono, monospace">
                    DC/AC {a.dcAcRatio.toFixed(2)} · {a.inverter.phases}Φ {a.inverter.acOutputVoltageV}V
                  </text>
                  <text x="404" y={y + 31} fontSize="8.5" fontWeight="700" fill={statusColor}>
                    {a.status.toUpperCase()}
                  </text>

                  {/* AC Cable line to Bus */}
                  <line x1="550" y1={y} x2={busX} y2={y} stroke="#0f172a" strokeWidth="2.2" />
                  <text
                    x="635"
                    y={y - 12}
                    fontSize="9.5"
                    fill="#334155"
                    textAnchor="middle"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    AC {a.acCable?.crossSectionMm2 ?? 35} mm² · ΔV {a.acVoltageDropPct.toFixed(2)}%
                  </text>

                  {/* Breaker Symbol */}
                  <rect x="611" y={y - 8} width="48" height="16" rx="2" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.4" />
                  <text x="635" y={y + 3} fontSize="8.5" fontWeight="700" fill="#0f172a" textAnchor="middle" fontFamily="IBM Plex Mono, monospace">
                    {a.recommendedAcBreakerA}A
                  </text>
                </g>
              );
            })}

            {/* Connection from AC Busbar to MDB & Utility Grid */}
            <line x1={busX} y1={gridY} x2="800" y2={gridY} stroke="#0f172a" strokeWidth="3.2" />

            {/* MDB Box */}
            <rect x="800" y={gridY - 40} width="102" height="80" rx="4" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
            <text x="851" y={gridY - 12} fontSize="11" fontWeight="700" fill="#0f172a" textAnchor="middle">
              AC MDB
            </text>
            <text x="851" y={gridY + 5} fontSize="9.5" fill="#334155" textAnchor="middle" fontFamily="IBM Plex Mono, monospace">
              {electrical.totalAcKw.toFixed(0)} kW
            </text>
            <text x="851" y={gridY + 21} fontSize="8.5" fill="#64748b" textAnchor="middle">
              SPD + Meter
            </text>

            {/* Grid Connection */}
            <line x1="902" y1={gridY} x2="942" y2={gridY} stroke="#0f172a" strokeWidth="2.5" />
            <circle cx="972" cy={gridY} r="30" fill="#ecfdf5" stroke="#16a34a" strokeWidth="2" />
            <text x="972" y={gridY - 3} fontSize="10" fontWeight="700" fill="#15803d" textAnchor="middle">
              GRID
            </text>
            <text x="972" y={gridY + 11} fontSize="8.5" fill="#166534" textAnchor="middle">
              Tie-in
            </text>
          </svg>
        )}
      </div>
    </div>
  );
};
