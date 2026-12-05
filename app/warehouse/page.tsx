'use client';

import React from 'react';
import Link from 'next/link';
import { Icons } from '../components/Icons';

const WH_MODULES = [
  {
    id: 'entry',
    path: '/warehouse/entry',
    title: 'Product Entry',
    desc: 'Record inbound inventory receipts from Donor, Other Partner, Contingency stock & Bulk Entry',
    icon: <Icons.Download />,
    gradient: 'from-emerald-600 to-teal-700',
  },
  {
    id: 'transfer',
    path: '/warehouse/transfer',
    title: 'Product Transfer',
    desc: 'Direct stock transfer to other Warehouses, Partners or Contingency',
    icon: <Icons.Upload />,
    gradient: 'from-amber-500 to-orange-600',
  },
  {
    id: 'gap-damage',
    path: '/warehouse/gap-damage',
    title: 'Gap & Damage',
    desc: 'Log missing, leaked or damaged goods with atomic stock adjustment',
    icon: <Icons.Trash />,
    gradient: 'from-rose-500 to-red-600',
  },
  {
    id: 'stock',
    path: '/warehouse/stock',
    title: 'Current Stock',
    desc: 'View real-time inventory balances across your assigned warehouses',
    icon: <Icons.Dashboard />,
    gradient: 'from-indigo-600 to-violet-700',
  },
];

export default function WarehousePanelPage() {
  return (
    <div className="flex flex-col h-full bg-slate-50 w-full animate-in fade-in duration-500">
      <header className="flex h-16 bg-white border-b border-slate-200 items-center px-6 pr-20 shrink-0 shadow-2xs">
        <div>
          <h2 className="text-lg font-black text-slate-900 leading-tight">Warehouse Management</h2>
          <p className="text-[11px] font-semibold text-slate-500">
            Atomic stock operations &amp; real-time inventory tracking
          </p>
        </div>
      </header>
      <div className="flex-1 overflow-y-auto p-6">
        <h3 className="text-xs font-extrabold text-slate-600 mb-4 uppercase tracking-wider">
          Inventory Operations
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {WH_MODULES.map((mod) => (
            <Link
              key={mod.id}
              href={mod.path}
              className={`group rounded-2xl p-5 flex items-start space-x-4 bg-gradient-to-br ${mod.gradient} shadow-md hover:-translate-y-1 hover:shadow-xl transition-all duration-300 border border-white/10`}
            >
              <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center shrink-0 text-white shadow-inner">
                {mod.icon}
              </div>
              <div className="flex-1 text-white">
                <h3 className="text-base font-black mb-1 group-hover:text-white/95 leading-tight">
                  {mod.title}
                </h3>
                <p className="text-[11px] font-medium text-white/85 leading-relaxed">{mod.desc}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}