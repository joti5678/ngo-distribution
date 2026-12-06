'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  KeyRound,
  Link2,
  ShieldCheck,
  UserCog,
  Users,
} from 'lucide-react';

const MANAGEMENT_MODULES = [
  {
    id: 'users',
    path: '/admin/user-page-management/users',
    title: 'User Management',
    desc: 'Create encrypted user accounts, assign roles, link Warehouses & DPs, and bulk upload.',
    icon: UserCog,
    gradient: 'from-violet-600 to-indigo-600',
    softBg: 'bg-violet-50 border-violet-200 hover:border-violet-400',
    accentText: 'text-violet-700',
    badge: 'Master Password Protected',
  },
  {
    id: 'roles',
    path: '/admin/user-page-management/roles',
    title: 'Role Management',
    desc: 'Create, edit, and organize system roles (Admin, Warehouse Officer, DP Focal, etc.).',
    icon: Users,
    gradient: 'from-blue-600 to-cyan-600',
    softBg: 'bg-blue-50 border-blue-200 hover:border-blue-400',
    accentText: 'text-blue-700',
    badge: 'RBAC Core',
  },
  {
    id: 'routes',
    path: '/admin/user-page-management/routes',
    title: 'Route & Menu Builder',
    desc: 'Register dynamic sidebar folders, sub-pages, URL paths, active state & display sequence.',
    icon: Link2,
    gradient: 'from-indigo-600 to-sky-600',
    softBg: 'bg-indigo-50 border-indigo-200 hover:border-indigo-400',
    accentText: 'text-indigo-700',
    badge: 'Live Navigation',
  },
  {
    id: 'access',
    path: '/admin/user-page-management/access',
    title: 'Page Access Control',
    desc: 'Configure hierarchical wildcard folder access or granular per-page role permissions.',
    icon: KeyRound,
    gradient: 'from-emerald-600 to-teal-600',
    softBg: 'bg-emerald-50 border-emerald-200 hover:border-emerald-400',
    accentText: 'text-emerald-700',
    badge: 'Security Matrix',
  },
  {
    id: 'sessions',
    path: '#',
    title: 'Active Sessions & IP Monitor',
    desc: 'View live logged-in users, IP addresses, device info, and execute 1-click Force Logout.',
    icon: ShieldCheck,
    gradient: 'from-slate-600 to-slate-700',
    softBg: 'bg-slate-50 border-slate-200',
    accentText: 'text-slate-500',
    badge: 'Coming Next',
    disabled: true,
  },
];

export default function UserPageManagementHub() {
  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white border-b border-slate-800 px-4 md:px-6 py-4 sticky top-0 z-20 shadow-md">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/dashboard"
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              title="Back to Dashboard"
            >
              <ArrowLeft size={18} />
            </Link>
            <div className="w-10 h-10 rounded-xl bg-indigo-500/25 border border-indigo-400/40 flex items-center justify-center text-cyan-300 shrink-0">
              <ShieldCheck size={22} />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg md:text-xl font-black tracking-tight truncate">
                Access Control Hub
              </h1>
              <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
                Unified Users, Roles, Dynamic Routes &amp; Security Matrix
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 md:p-6 space-y-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-base md:text-lg font-black text-slate-900">
            Security &amp; Authorization Modules
          </h2>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1 leading-relaxed">
            All modules below run through server-verified Super Admin APIs and enforce your unified
            Common Master Password for sensitive changes.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">
          {MANAGEMENT_MODULES.map((mod) => {
            const IconComp = mod.icon;
            if (mod.disabled) {
              return (
                <div
                  key={mod.id}
                  className="rounded-2xl p-5 border-2 border-dashed border-slate-300 bg-white/70 opacity-75 flex flex-col justify-between gap-4 cursor-not-allowed"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${mod.gradient} text-white flex items-center justify-center shadow-sm`}
                      >
                        <IconComp size={22} />
                      </div>
                      <span className="text-[10px] font-black uppercase px-2.5 py-1 rounded-full bg-slate-200 text-slate-600">
                        {mod.badge}
                      </span>
                    </div>
                    <div>
                      <h3 className="text-base font-black text-slate-800">{mod.title}</h3>
                      <p className="text-xs font-semibold text-slate-500 mt-1 leading-relaxed">
                        {mod.desc}
                      </p>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <Link
                key={mod.id}
                href={mod.path}
                className={`group rounded-2xl p-5 border-2 bg-white shadow-xs hover:shadow-lg hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-5 ${mod.softBg}`}
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${mod.gradient} text-white flex items-center justify-center shadow-md group-hover:scale-105 transition-transform`}
                    >
                      <IconComp size={22} />
                    </div>
                    <span className="text-[10px] font-black uppercase px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 shadow-2xs">
                      {mod.badge}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900">{mod.title}</h3>
                    <p className="text-xs font-semibold text-slate-600 mt-1 leading-relaxed">
                      {mod.desc}
                    </p>
                  </div>
                </div>

                <div
                  className={`flex items-center justify-between pt-3 border-t border-slate-200/80 text-xs font-black uppercase tracking-wider ${mod.accentText}`}
                >
                  <span>Open Module</span>
                  <ArrowRight
                    size={16}
                    className="transition-transform group-hover:translate-x-1"
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </main>
    </div>
  );
}