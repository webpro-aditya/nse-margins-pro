import { usePage } from '@inertiajs/react';
import { useState } from 'react';
import ExtranetPageShell from '@/Components/Extranet/ExtranetPageShell';
import { formatAsOnDateTime, formatClientError } from '@/lib/utils';
import { PageProps } from '@/types';
import { ChevronDown, ChevronRight, Download, FileText, Folder } from 'lucide-react';

interface ArchiveNodeMeta {
    id: number;
    name: string;
    type: string;
    size: number | null;
    is_downloaded: boolean;
    nse_modified_at: string | null;
}

interface ArchiveTreeNode {
    name: string;
    meta: ArchiveNodeMeta | null;
    children: ArchiveTreeNode[];
}

interface ArchivesProps extends Record<string, unknown> {
    scope: 'member' | 'common';
    segment: string;
    memberCode?: string;
    memberName?: string;
    segments: string[];
    treeByDate: Record<string, ArchiveTreeNode[]>;
    syncMeta: {
        lastSynced: string | null;
        lastSyncedAt?: string | null;
    };
}

function getCsrfToken(): string {
    return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
}

export default function ExtranetArchives({
    scope,
    segment,
    memberCode = '-',
    memberName = 'Trading Member',
    treeByDate,
    syncMeta,
}: PageProps<ArchivesProps>) {
    const { appDebug } = usePage<PageProps>().props;
    const isDebug = Boolean(appDebug);
    const segUpper = (segment || 'CM').toUpperCase();
    const dates = Object.keys(treeByDate);

    const [openDates, setOpenDates] = useState<Record<string, boolean>>(() =>
        dates[0] ? { [dates[0]]: true } : {}
    );
    const [downloadingId, setDownloadingId] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);

    const toggleDate = (date: string) => {
        setOpenDates((prev) => ({ ...prev, [date]: !prev[date] }));
    };

    const handleArchiveDownload = async (fileId: number, archiveDate: string) => {
        setDownloadingId(fileId);
        setError(null);

        try {
            const response = await fetch(`/api/extranet/download/prepare/${fileId}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': getCsrfToken(),
                },
                body: JSON.stringify({ source: 'archive', date: archiveDate }),
            });

            const payload = (await response.json()) as {
                success?: boolean;
                url?: string;
                message?: string;
            };

            if (!response.ok || !payload.success || !payload.url) {
                setError(
                    formatClientError(
                        'Archive download failed. Please try again later.',
                        payload.message,
                        isDebug
                    )
                );
                return;
            }

            window.location.assign(payload.url);
        } catch (err) {
            setError(
                formatClientError(
                    'Archive download failed. Please try again later.',
                    err,
                    isDebug
                )
            );
        } finally {
            setDownloadingId(null);
        }
    };

    const getExportData = () => {
        const headers = ['DATE', 'ITEM NAME', 'TYPE', 'LAST UPDATED'];
        const rows: (string | number)[][] = [];

        const walk = (nodes: ArchiveTreeNode[], date: string) => {
            nodes.forEach((n) => {
                rows.push([
                    date,
                    n.name,
                    n.children.length > 0 || n.meta?.type === 'Folder' ? 'Folder' : 'File',
                    n.meta?.nse_modified_at ? formatAsOnDateTime(n.meta.nse_modified_at) : '—',
                ]);
                if (n.children.length > 0) {
                    walk(n.children, date);
                }
            });
        };

        dates.forEach((d) => walk(treeByDate[d] ?? [], d));
        return { headers, rows };
    };

    const renderNodes = (nodes: ArchiveTreeNode[], archiveDate: string, depth = 0) =>
        nodes.map((node) => {
            const isFolder = node.children.length > 0 || node.meta?.type === 'Folder';

            return (
                <div
                    key={`${archiveDate}-${depth}-${node.name}`}
                    className="border-l border-slate-200 pl-3 ml-2"
                >
                    <div className="flex items-center justify-between py-1.5 text-xs hover:bg-slate-50 px-2 rounded transition-colors">
                        <div className="flex items-center gap-2 font-medium text-slate-800">
                            {isFolder ? (
                                <Folder className="w-4 h-4 fill-amber-300 text-amber-600 shrink-0" />
                            ) : (
                                <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                            )}
                            <span>{node.name}</span>
                            {node.meta?.nse_modified_at && (
                                <span className="text-[11px] text-slate-400">
                                    ({formatAsOnDateTime(node.meta.nse_modified_at)})
                                </span>
                            )}
                        </div>

                        {node.meta && node.meta.type !== 'Folder' && (
                            <button
                                type="button"
                                onClick={() => void handleArchiveDownload(node.meta!.id, archiveDate)}
                                disabled={downloadingId === node.meta.id}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-600 hover:text-white border border-indigo-200 rounded transition-colors disabled:opacity-60"
                            >
                                <Download className="w-3.5 h-3.5" />
                                <span>
                                    {downloadingId === node.meta.id ? 'Preparing...' : 'Download'}
                                </span>
                            </button>
                        )}
                    </div>
                    {node.children.length > 0 && renderNodes(node.children, archiveDate, depth + 1)}
                </div>
            );
        });

    return (
        <ExtranetPageShell
            segment={segUpper}
            scope={scope}
            activeView="archives"
            memberCode={memberCode}
            memberName={memberName}
            asOnDateTime={formatAsOnDateTime(syncMeta.lastSyncedAt || null)}
            exportTitle={`${segUpper} ${scope.toUpperCase()} EXTRANET ARCHIVES`}
            getExportData={getExportData}
        >
            <div>
                <div className="flex justify-between items-center mb-3">
                    <h3 className="font-bold text-slate-800 text-sm uppercase flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-indigo-500" />
                        {segUpper} EXTRANET ARCHIVE HISTORY ({scope.toUpperCase()})
                    </h3>
                </div>

                {error && (
                    <div className="mb-3 px-4 py-2.5 rounded border border-red-200 bg-red-50 text-red-700 text-xs font-medium">
                        {error}
                    </div>
                )}

                <div className="space-y-2.5">
                    {dates.length === 0 ? (
                        <div className="border border-slate-300 rounded p-8 text-center text-xs text-slate-500 font-medium">
                            No {segUpper} archive data available
                        </div>
                    ) : (
                        dates.map((date) => {
                            const isOpen = Boolean(openDates[date]);
                            const nodes = treeByDate[date] ?? [];
                            return (
                                <div
                                    key={date}
                                    className="border border-slate-300 rounded overflow-hidden shadow-xs"
                                >
                                    <button
                                        type="button"
                                        onClick={() => toggleDate(date)}
                                        className={`w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold transition-colors ${
                                            isOpen
                                                ? 'bg-[#800000] text-white'
                                                : 'bg-slate-50 hover:bg-slate-100 text-slate-800'
                                        }`}
                                    >
                                        <span className="inline-flex items-center gap-2">
                                            {isOpen ? (
                                                <ChevronDown className="w-4 h-4" />
                                            ) : (
                                                <ChevronRight className="w-4 h-4" />
                                            )}
                                            <span>{date}</span>
                                        </span>
                                        <span
                                            className={`text-[11px] font-semibold ${
                                                isOpen ? 'text-white/90' : 'text-slate-500'
                                            }`}
                                        >
                                            {nodes.length} root item(s)
                                        </span>
                                    </button>
                                    {isOpen && (
                                        <div className="p-3 bg-white border-t border-slate-200">
                                            {renderNodes(nodes, date)}
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
            </div>
        </ExtranetPageShell>
    );
}
