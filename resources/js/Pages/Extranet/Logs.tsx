import { Head, Link, router } from '@inertiajs/react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/Components/ui/button';
import { PageProps } from '@/types';
import { ArrowLeft, History } from 'lucide-react';

interface ApiLogRow {
    id: number;
    segment: string;
    endpoint: string;
    response_status: number | null;
    error_message: string | null;
    duration_ms: number | null;
    created_at: string;
}

interface SyncJobSummary {
    id: number;
    scope: string;
    segment: string;
    status: string;
    last_synced_at: string | null;
    created_count: number;
    updated_count: number;
    deleted_count: number;
    error_message: string | null;
}

interface LogsProps extends Record<string, unknown> {
    logs: {
        data: ApiLogRow[];
        from?: number | null;
        to?: number | null;
        total?: number;
        last_page?: number;
        links: Array<{ url: string | null; label: string; active: boolean }>;
    };
    syncJobs: SyncJobSummary[];
    memberCode?: string;
    filters: {
        scope: string;
        segment: string;
    };
    segments: string[];
}

export default function ExtranetLogs({
    logs,
    syncJobs,
    memberCode = '',
    filters,
    segments,
}: PageProps<LogsProps>) {
    const backSegment = (filters.segment || 'CM').toLowerCase();

    return (
        <DashboardLayout header="EXTRANET SYNC & API LOGS">
            <Head title="NSE Extranet Sync Logs" />

            <div className="p-6 max-w-[1500px] mx-auto space-y-6">
                {/* 1. Header Card */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-4 rounded border border-slate-200 shadow-sm gap-4">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-700 shrink-0">
                            <History className="h-6 w-6" />
                        </div>
                        <div>
                            <h1 className="text-xl font-bold text-slate-800">
                                EXTRANET SYNC JOBS &amp; API LOGS
                                {memberCode ? ` (${memberCode})` : ''}
                            </h1>
                            <p className="text-sm text-slate-500 mt-1 font-medium">
                                Folder sync status across scopes &amp; NseApiLog audit history
                            </p>
                        </div>
                    </div>

                    <Link href={`/extranet/${backSegment}`}>
                        <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5 text-xs h-8 bg-slate-50 hover:bg-slate-800 hover:text-white transition-colors"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            Back to Extranet
                        </Button>
                    </Link>
                </div>

                {/* 2. Sync Job Cards */}
                <div className="bg-white border border-slate-200 shadow-sm p-5 rounded space-y-4">
                    <h3 className="font-bold text-slate-800 text-sm uppercase flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-indigo-500" />
                        SEGMENT SYNC JOB STATUS
                    </h3>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {syncJobs.length === 0 ? (
                            <p className="col-span-full text-xs text-slate-500">
                                No Extranet sync jobs executed yet.
                            </p>
                        ) : (
                            syncJobs.map((job) => (
                                <div
                                    key={job.id}
                                    className="border border-slate-200 rounded p-3 bg-slate-50 text-xs"
                                >
                                    <div className="flex items-center justify-between font-bold text-slate-800">
                                        <span>
                                            {job.scope.toUpperCase()} / {job.segment}
                                        </span>
                                        <span
                                            className={`px-2 py-0.5 rounded text-[10px] uppercase ${
                                                job.status === 'completed'
                                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                    : job.status === 'failed'
                                                    ? 'bg-red-50 text-red-700 border border-red-200'
                                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                            }`}
                                        >
                                            {job.status}
                                        </span>
                                    </div>
                                    <div className="text-slate-600 mt-1.5 font-medium">
                                        +{job.created_count} new &bull; {job.updated_count} mod &bull; -
                                        {job.deleted_count} del
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </div>

                {/* 3. Filter + Maroon Table */}
                <div className="bg-white border border-slate-200 shadow-sm p-5 rounded space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="font-bold text-slate-800 text-sm uppercase flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-indigo-500" />
                            NSE API AUDIT LOGS
                        </h3>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                            <select
                                value={filters.scope}
                                onChange={(e) =>
                                    router.get('/extranet/logs', {
                                        scope: e.target.value,
                                        segment: filters.segment,
                                    })
                                }
                                className="border border-slate-300 rounded px-3 py-1.5 bg-white font-semibold text-slate-700 text-xs"
                            >
                                <option value="">All Scopes</option>
                                <option value="member">Member</option>
                                <option value="common">Common</option>
                            </select>

                            <select
                                value={filters.segment}
                                onChange={(e) =>
                                    router.get('/extranet/logs', {
                                        scope: filters.scope,
                                        segment: e.target.value,
                                    })
                                }
                                className="border border-slate-300 rounded px-3 py-1.5 bg-white font-semibold text-slate-700 text-xs"
                            >
                                <option value="">All Segments</option>
                                {segments.map((seg) => (
                                    <option key={seg} value={seg}>
                                        {seg}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="overflow-x-auto border border-slate-300 rounded shadow-sm">
                        <table className="w-full text-xs text-left border-collapse">
                            <thead className="bg-[#800000] text-white">
                                <tr>
                                    <th className="border border-slate-400 px-3 py-2.5 text-left font-semibold text-[11px] uppercase">
                                        Scope / Segment
                                    </th>
                                    <th className="border border-slate-400 px-3 py-2.5 text-left font-semibold text-[11px] uppercase">
                                        Endpoint
                                    </th>
                                    <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] uppercase">
                                        Status
                                    </th>
                                    <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] uppercase">
                                        Duration
                                    </th>
                                    <th className="border border-slate-400 px-3 py-2.5 text-left font-semibold text-[11px] uppercase">
                                        Details
                                    </th>
                                    <th className="border border-slate-400 px-3 py-2.5 text-left font-semibold text-[11px] uppercase">
                                        Time (IST)
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {logs.data.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={6}
                                            className="text-center p-8 text-slate-500 font-medium bg-slate-50/50"
                                        >
                                            No Extranet API log entries recorded yet.
                                        </td>
                                    </tr>
                                ) : (
                                    logs.data.map((row) => (
                                        <tr
                                            key={row.id}
                                            className="hover:bg-slate-50 border-b border-slate-200 transition-colors"
                                        >
                                            <td className="border border-slate-300 px-3 py-2 font-semibold text-slate-800">
                                                {row.segment}
                                            </td>
                                            <td className="border border-slate-300 px-3 py-2 font-mono text-[11px] text-slate-700">
                                                {row.endpoint}
                                            </td>
                                            <td className="border border-slate-300 px-3 py-2 text-center font-bold">
                                                <span
                                                    className={
                                                        row.response_status && row.response_status < 400
                                                            ? 'text-emerald-700'
                                                            : 'text-red-700'
                                                    }
                                                >
                                                    {row.response_status ?? 'ERR'}
                                                </span>
                                            </td>
                                            <td className="border border-slate-300 px-3 py-2 text-right tabular-nums text-slate-700">
                                                {row.duration_ms !== null ? `${row.duration_ms} ms` : '—'}
                                            </td>
                                            <td className="border border-slate-300 px-3 py-2 text-slate-600 max-w-sm truncate">
                                                {row.error_message || 'OK'}
                                            </td>
                                            <td className="border border-slate-300 px-3 py-2 text-slate-600 tabular-nums">
                                                {new Date(row.created_at).toLocaleString('en-IN', {
                                                    timeZone: 'Asia/Kolkata',
                                                })}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {logs.links.length > 3 && (
                        <div className="flex flex-wrap items-center justify-end gap-1 pt-2">
                            {logs.links.map((link, index) => {
                                const label = link.label
                                    .replace('&laquo;', '«')
                                    .replace('&raquo;', '»');
                                return (
                                    <button
                                        key={index}
                                        type="button"
                                        onClick={() =>
                                            link.url &&
                                            router.visit(link.url, {
                                                preserveScroll: true,
                                                preserveState: true,
                                            })
                                        }
                                        disabled={!link.url}
                                        className={`px-3 py-1.5 text-xs border rounded transition-colors ${
                                            link.active
                                                ? 'bg-[#800000] text-white border-[#800000]'
                                                : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-300'
                                        } ${!link.url ? 'opacity-40 cursor-not-allowed' : ''}`}
                                        dangerouslySetInnerHTML={{ __html: label }}
                                    />
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
}
