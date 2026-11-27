import { Head, Link, router } from '@inertiajs/react';
import { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/Components/ui/button';
import { PageProps } from '@/types';
import {
    Archive,
    ArrowLeft,
    ChevronDown,
    ChevronRight,
    Download,
    FileText,
    Folder,
} from 'lucide-react';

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
    segments: string[];
    treeByDate: Record<string, ArchiveTreeNode[]>;
    syncMeta: {
        lastSynced: string | null;
    };
}

function getCsrfToken(): string {
    return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
}

export default function ExtranetArchives({
    scope,
    segment,
    memberCode = '',
    segments,
    treeByDate,
    syncMeta,
}: PageProps<ArchivesProps>) {
    const segUpper = (segment || 'CM').toUpperCase();
    const segLower = segUpper.toLowerCase();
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
                setError(payload.message || 'Archive download failed.');
                return;
            }

            window.location.assign(payload.url);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Archive download failed.');
        } finally {
            setDownloadingId(null);
        }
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
                                    ({node.meta.nse_modified_at})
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
        <DashboardLayout header={`EXTRANET ARCHIVES - ${segUpper}`}>
            <Head title={`NSE Extranet Archives - ${segUpper}`} />

            <div className="p-6 max-w-[1500px] mx-auto space-y-6">
                {/* 1. Header Card */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-4 rounded border border-slate-200 shadow-sm gap-4">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-700 shrink-0">
                            <Archive className="h-6 w-6" />
                        </div>
                        <div>
                            <h1 className="text-xl font-bold text-slate-800">
                                EXTRANET ARCHIVE HISTORY — {segUpper}
                                {memberCode ? ` (${memberCode})` : ''}
                            </h1>
                            <p className="text-sm text-slate-500 mt-1 font-medium">
                                Scope: {scope.toUpperCase()} &nbsp;|&nbsp; Segment: {segUpper}{' '}
                                &nbsp;|&nbsp; Last Synced: {syncMeta.lastSynced || 'Never'}
                            </p>
                        </div>
                    </div>

                    <Link href={`/extranet/${segLower}?scope=${scope}`}>
                        <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5 text-xs h-8 bg-slate-50 hover:bg-slate-800 hover:text-white transition-colors"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            Back to {segUpper} Extranet
                        </Button>
                    </Link>
                </div>

                {/* 2. Main Archive Tree Card */}
                <div className="bg-white border border-slate-200 shadow-sm p-5 rounded space-y-6">
                    {/* Segment & Scope Controls */}
                    <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-wrap items-center gap-6 text-sm font-semibold text-slate-700">
                            <span className="text-slate-500 uppercase text-xs tracking-wider">
                                Archive Segment:
                            </span>
                            {segments.map((seg) => (
                                <label
                                    key={seg}
                                    className="flex items-center gap-2 cursor-pointer hover:text-indigo-600 transition-colors"
                                >
                                    <input
                                        type="radio"
                                        name="archiveSegment"
                                        checked={segUpper === seg}
                                        onChange={() =>
                                            router.get('/extranet/archives', { scope, segment: seg })
                                        }
                                        className="text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                                    />
                                    {seg}
                                </label>
                            ))}
                        </div>

                        <div className="flex items-center gap-2 text-xs font-bold">
                            {(['member', 'common'] as const).map((sc) => (
                                <button
                                    key={sc}
                                    type="button"
                                    onClick={() =>
                                        router.get('/extranet/archives', {
                                            scope: sc,
                                            segment: segUpper,
                                        })
                                    }
                                    className={`px-3 py-1 rounded border transition-colors uppercase ${
                                        scope === sc
                                            ? 'bg-[#800000] text-white border-[#800000]'
                                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                    }`}
                                >
                                    {sc}
                                </button>
                            ))}
                        </div>
                    </div>

                    {error && (
                        <div className="px-4 py-2.5 rounded border border-red-200 bg-red-50 text-red-700 text-xs font-medium">
                            {error}
                        </div>
                    )}

                    <div className="space-y-2.5">
                        <h3 className="font-bold text-slate-800 text-sm uppercase flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-indigo-500" />
                            DATE-WISE ARCHIVE TREE
                        </h3>

                        {dates.length === 0 ? (
                            <div className="py-12 text-center text-xs text-slate-500 font-medium border border-slate-200 rounded bg-slate-50/50">
                                No archived Extranet records found prior to today for{' '}
                                {scope.toUpperCase()} / {segUpper}.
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
            </div>
        </DashboardLayout>
    );
}
