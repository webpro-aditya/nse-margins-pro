import { ReactNode } from 'react';
import { Head, router } from '@inertiajs/react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import ExportButtons from '@/Components/ExportButtons';
import { User } from 'lucide-react';

export type ExtranetActiveView = 'member' | 'common' | 'archives' | 'logs';

interface ExtranetPageShellProps {
    segment: string;
    scope: 'member' | 'common';
    activeView: ExtranetActiveView;
    memberCode?: string;
    memberName?: string;
    asOnDateTime: string;
    isSyncing?: boolean;
    mockApi?: boolean;
    exportTitle: string;
    getExportData?: () => { headers: string[]; rows: (string | number)[][] };
    onScopeChange?: (nextScope: 'member' | 'common') => void;
    statusRightSlot?: ReactNode;
    children: ReactNode;
}

export default function ExtranetPageShell({
    segment,
    scope,
    activeView,
    memberCode = '-',
    memberName = 'Trading Member',
    asOnDateTime,
    isSyncing = false,
    mockApi = false,
    exportTitle,
    getExportData,
    onScopeChange,
    statusRightSlot,
    children,
}: ExtranetPageShellProps) {
    const segUpper = (segment || 'CM').toUpperCase();
    const segLower = segUpper.toLowerCase();
    const displayCode = memberCode || '-';
    const displayName = memberName || 'Trading Member';

    const switchScope = (nextScope: 'member' | 'common') => {
        if (onScopeChange) {
            onScopeChange(nextScope);
            return;
        }

        if (activeView === 'archives') {
            router.get('/extranet/archives', { scope: nextScope, segment: segUpper });
            return;
        }

        if (activeView === 'logs') {
            router.get('/extranet/logs', { scope: nextScope, segment: segUpper });
            return;
        }

        router.get(`/extranet/${segLower}`, { scope: nextScope });
    };

    const handleViewChange = (nextView: ExtranetActiveView) => {
        if (nextView === 'member' || nextView === 'common') {
            if (activeView === nextView) return;
            if (onScopeChange && (activeView === 'member' || activeView === 'common')) {
                onScopeChange(nextView);
                return;
            }
            router.get(`/extranet/${segLower}`, { scope: nextView });
            return;
        }

        if (nextView === 'archives') {
            router.get('/extranet/archives', { scope, segment: segUpper });
            return;
        }

        router.get('/extranet/logs', { scope, segment: segUpper });
    };

    return (
        <DashboardLayout header={`EXTRANET MANAGEMENT - ${segUpper}`}>
            <Head title={`${segUpper} Extranet`} />

            <div className="p-6 max-w-[1500px] mx-auto space-y-6">
                {/* 1. Member / Header Information (Exact Match to Margins Header Card) */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-4 rounded border border-slate-200 shadow-sm">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-700">
                            <User className="h-6 w-6" />
                        </div>
                        <div>
                            <div className="flex items-center gap-3 flex-wrap">
                                <h1 className="text-xl font-bold text-slate-800">
                                    {displayName} ({displayCode})
                                </h1>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
                                    <span
                                        className={`w-2 h-2 rounded-full ${
                                            isSyncing
                                                ? 'bg-indigo-500 animate-ping'
                                                : 'bg-emerald-500 animate-pulse'
                                        }`}
                                    />
                                    {isSyncing ? 'Syncing Live...' : 'Live Sync Active'}
                                </span>
                                {mockApi && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                        Mock Mode
                                    </span>
                                )}
                            </div>
                            <p className="text-sm text-slate-500 mt-1 font-medium">
                                Segment: {segUpper} &nbsp;|&nbsp; As-on Date/Time: {asOnDateTime}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-col gap-3 mt-4 sm:mt-0">
                        <div className="flex gap-4">
                            <select
                                aria-label="Extranet Section"
                                value="extranet"
                                onChange={() => router.get(`/extranet/${segLower}`, { scope })}
                                className="border border-slate-300 rounded px-4 py-1.5 bg-white text-xs font-bold text-slate-700"
                            >
                                <option value="extranet">EXTRANET</option>
                            </select>

                            <select
                                aria-label="Extranet Scope"
                                value={scope}
                                onChange={(e) =>
                                    switchScope(e.target.value === 'common' ? 'common' : 'member')
                                }
                                className="border border-slate-300 rounded px-4 py-1.5 bg-white text-slate-700 text-xs font-bold"
                            >
                                <option value="member">MEMBER</option>
                                <option value="common">COMMON</option>
                            </select>
                        </div>

                        <ExportButtons
                            getData={getExportData}
                            title={exportTitle}
                            segment={segUpper}
                            memberCode={displayCode}
                        />
                    </div>
                </div>

                {/* 2. Main White Card (Exact Match to Margins Data Container) */}
                <div className="bg-white border border-slate-200 shadow-sm p-5 rounded space-y-6">
                    {/* View Modes Selection (Matches Margins Radio Strip) */}
                    <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-wrap items-center gap-6 text-sm font-semibold text-slate-700">
                            <span className="text-slate-500 uppercase text-xs tracking-wider">
                                Extranet Type / View:
                            </span>
                            <label className="flex items-center gap-2 cursor-pointer hover:text-indigo-600 transition-colors">
                                <input
                                    type="radio"
                                    name="extranetViewMode"
                                    checked={activeView === 'member'}
                                    onChange={() => handleViewChange('member')}
                                    className="text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                                />
                                Member Folder
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer hover:text-indigo-600 transition-colors">
                                <input
                                    type="radio"
                                    name="extranetViewMode"
                                    checked={activeView === 'common'}
                                    onChange={() => handleViewChange('common')}
                                    className="text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                                />
                                Common Folder
                            </label>
                        </div>

                        {statusRightSlot}
                    </div>

                    {children}
                </div>
            </div>
        </DashboardLayout>
    );
}
