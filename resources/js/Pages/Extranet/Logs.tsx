import { router, usePage } from '@inertiajs/react';
import ExtranetPageShell from '@/Components/Extranet/ExtranetPageShell';
import { formatAsOnDateTime } from '@/lib/utils';
import { PageProps } from '@/types';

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
    memberName?: string;
    filters: {
        scope: string;
        segment: string;
    };
    segments: string[];
}

export default function ExtranetLogs({
    logs,
    syncJobs,
    memberCode = '-',
    memberName = 'Trading Member',
    filters,
    segments,
}: PageProps<LogsProps>) {
    const { appDebug } = usePage<PageProps>().props;
    const isDebug = Boolean(appDebug);
    const activeScope: 'member' | 'common' = filters.scope === 'common' ? 'common' : 'member';
    const activeSegment = (filters.segment || 'CM').toUpperCase();

    const getExportData = () => {
        const headers = ['SCOPE / SEGMENT', 'ENDPOINT', 'STATUS', 'DURATION', 'DETAILS', 'TIME'];
        const rows = logs.data.map((row) => [
            row.segment,
            row.endpoint,
            row.response_status ?? 'ERR',
            row.duration_ms !== null ? `${row.duration_ms} ms` : '—',
            row.error_message ? (isDebug ? row.error_message : 'Request failed') : 'OK',
            formatAsOnDateTime(row.created_at),
        ]);
        return { headers, rows };
    };

    return (
        <ExtranetPageShell
            segment={activeSegment}
            scope={activeScope}
            activeView="logs"
            memberCode={memberCode}
            memberName={memberName}
            asOnDateTime={formatAsOnDateTime(logs.data[0]?.created_at || null)}
            exportTitle={`${activeSegment} EXTRANET SYNC LOGS`}
            getExportData={getExportData}
        >
            <div className="space-y-6">
                {/* Segment Job Summary */}
                <div>
                    <div className="flex justify-between items-center mb-3">
                        <h3 className="font-bold text-slate-800 text-sm uppercase flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-indigo-500" />
                            SEGMENT SYNC JOB SUMMARY
                        </h3>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {syncJobs.length === 0 ? (
                            <div className="col-span-full border border-slate-300 rounded p-6 text-center text-xs text-slate-500 font-medium">
                                No Extranet sync jobs executed yet
                            </div>
                        ) : (
                            syncJobs.map((job) => (
                                <div
                                    key={job.id}
                                    className="border border-slate-300 rounded p-3 bg-slate-50 text-xs"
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

                {/* API Audit Logs Table (Maroon Header Style) */}
                <div>
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                        <h3 className="font-bold text-slate-800 text-sm uppercase flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-indigo-500" />
                            EXTRANET API AUDIT LOGS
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
                                className="border border-slate-300 rounded px-3 py-1.5 bg-white font-bold text-slate-700 text-xs"
                            >
                                <option value="">ALL SCOPES</option>
                                <option value="member">MEMBER</option>
                                <option value="common">COMMON</option>
                            </select>

                            <select
                                value={filters.segment}
                                onChange={(e) =>
                                    router.get('/extranet/logs', {
                                        scope: filters.scope,
                                        segment: e.target.value,
                                    })
                                }
                                className="border border-slate-300 rounded px-3 py-1.5 bg-white font-bold text-slate-700 text-xs"
                            >
                                <option value="">ALL SEGMENTS</option>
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
                                    <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">
                                        SCOPE / SEGMENT
                                    </th>
                                    <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">
                                        ENDPOINT
                                    </th>
                                    <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">
                                        STATUS
                                    </th>
                                    <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">
                                        DURATION
                                    </th>
                                    <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">
                                        DETAILS
                                    </th>
                                    <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold bg-[#600000]">
                                        TIME
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {logs.data.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={6}
                                            className="text-center p-8 text-slate-500 font-medium"
                                        >
                                            No Extranet API log data available
                                        </td>
                                    </tr>
                                ) : (
                                    logs.data.map((row) => (
                                        <tr
                                            key={row.id}
                                            className="hover:bg-slate-50 border-b border-slate-200"
                                        >
                                            <td className="border border-slate-300 px-3 py-2 text-center font-semibold text-slate-800">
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
                                                {row.error_message
                                                    ? isDebug
                                                        ? row.error_message
                                                        : 'Request failed'
                                                    : 'OK'}
                                            </td>
                                            <td className="border border-slate-300 px-3 py-2 text-center text-slate-600 tabular-nums">
                                                {formatAsOnDateTime(row.created_at)}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {logs.links.length > 3 && (
                        <div className="flex flex-wrap items-center justify-end gap-1 mt-3 pb-2">
                            <div className="text-xs text-slate-500 mr-4">
                                Showing {logs.from ?? 0} to {logs.to ?? logs.data.length} of{' '}
                                {logs.total ?? logs.data.length} results
                            </div>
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
        </ExtranetPageShell>
    );
}
