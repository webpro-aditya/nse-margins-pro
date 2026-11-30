import { router, usePage } from '@inertiajs/react';
import { FormEvent, useMemo, useState } from 'react';
import { Button } from '@/Components/ui/button';
import ExtranetPageShell from '@/Components/Extranet/ExtranetPageShell';
import { useExtranetSync } from '@/Hooks/useExtranetSync';
import { formatAsOnDateTime, formatClientError } from '@/lib/utils';
import { PageProps } from '@/types';
import {
    ChevronRight,
    Download,
    FileSpreadsheet,
    FileText,
    Folder,
    RefreshCcw,
    Search,
    X,
} from 'lucide-react';

export interface ExtranetItem {
    id: number;
    scope: 'member' | 'common';
    segment: string;
    parent_folder: string;
    name: string;
    type: 'Folder' | 'File' | string;
    path: string;
    size: number | null;
    is_downloaded: boolean;
    nse_created_at: string | null;
    nse_modified_at: string | null;
}

export interface ExtranetPaginator {
    data: ExtranetItem[];
    current_page: number;
    last_page: number;
    from?: number | null;
    to?: number | null;
    total: number;
    links: Array<{
        url: string | null;
        label: string;
        active: boolean;
    }>;
}

export interface ExtranetSyncMeta {
    status: string;
    lastSynced: string | null;
    lastSyncedAt?: string | null;
    isToday: boolean;
    created: number;
    updated: number;
    deleted: number;
    errorMessage: string | null;
}

export interface ExtranetSegmentPageProps extends Record<string, unknown> {
    scope: 'member' | 'common';
    segment: string;
    folder: string;
    memberCode?: string;
    memberName?: string;
    segments: string[];
    contents: ExtranetPaginator;
    filters: {
        search: string;
        sort: string;
        direction: 'asc' | 'desc';
    };
    syncMeta: ExtranetSyncMeta;
    mockApi: boolean;
}

function getCsrfToken(): string {
    return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
}

function formatBytes(bytes: number | null): string {
    if (!bytes || bytes <= 0) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ExtranetSegmentView({
    scope,
    segment,
    folder,
    memberCode = '-',
    memberName = 'Trading Member',
    contents,
    filters,
    syncMeta,
    mockApi,
}: ExtranetSegmentPageProps) {
    const { appDebug } = usePage<PageProps>().props;
    const isDebug = Boolean(appDebug);
    const segUpper = (segment || 'CM').toUpperCase();
    const segLower = segUpper.toLowerCase();
    const basePath = `/extranet/${segLower}`;

    const [searchText, setSearchText] = useState(filters.search || '');
    const [selectedIds, setSelectedIds] = useState<number[]>([]);
    const [downloadingId, setDownloadingId] = useState<number | null>(null);
    const [bulkDownloading, setBulkDownloading] = useState(false);
    const [downloadError, setDownloadError] = useState<string | null>(null);

    const { isSyncing, syncResult, syncError, triggerSync } = useExtranetSync({
        scope,
        segment: segUpper,
        folder,
        autoSync: true,
    });

    const folderParts = useMemo(
        () => (folder ? folder.split('/').filter(Boolean) : []),
        [folder]
    );

    const downloadableIdsOnPage = useMemo(
        () => contents.data.filter((item) => item.type !== 'Folder').map((item) => item.id),
        [contents.data]
    );

    const allFilesSelected =
        downloadableIdsOnPage.length > 0 &&
        downloadableIdsOnPage.every((id) => selectedIds.includes(id));

    const asOnDateTime = useMemo(() => {
        const latestModified = contents.data.find((item) => Boolean(item.nse_modified_at))?.nse_modified_at;
        return formatAsOnDateTime(syncMeta.lastSyncedAt || latestModified || null);
    }, [contents.data, syncMeta.lastSyncedAt]);

    const navigateTo = (params: {
        nextScope?: 'member' | 'common';
        nextFolder?: string;
        nextSearch?: string;
        nextSort?: string;
        nextDirection?: 'asc' | 'desc';
    }) => {
        setSelectedIds([]);
        setDownloadError(null);
        router.get(
            basePath,
            {
                scope: params.nextScope ?? scope,
                folder: params.nextFolder !== undefined ? params.nextFolder : folder,
                search: params.nextSearch !== undefined ? params.nextSearch : filters.search,
                sort: params.nextSort ?? filters.sort,
                direction: params.nextDirection ?? filters.direction,
            },
            {
                preserveState: false,
                preserveScroll: true,
            }
        );
    };

    const handleSearchSubmit = (e: FormEvent) => {
        e.preventDefault();
        navigateTo({ nextSearch: searchText.trim() });
    };

    const handleSort = (column: string) => {
        const nextDir: 'asc' | 'desc' =
            filters.sort === column && filters.direction === 'asc' ? 'desc' : 'asc';
        navigateTo({ nextSort: column, nextDirection: nextDir });
    };

    const toggleSelectAll = () => {
        if (allFilesSelected) {
            setSelectedIds([]);
        } else {
            setSelectedIds(downloadableIdsOnPage);
        }
    };

    const toggleRow = (id: number) => {
        setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((existing) => existing !== id) : [...prev, id]
        );
    };

    const handleSingleDownload = async (item: ExtranetItem) => {
        setDownloadingId(item.id);
        setDownloadError(null);

        try {
            const response = await fetch(`/api/extranet/download/prepare/${item.id}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': getCsrfToken(),
                },
                body: JSON.stringify({ source: 'today' }),
            });

            const payload = (await response.json()) as {
                success?: boolean;
                url?: string;
                message?: string;
            };

            if (!response.ok || !payload.success || !payload.url) {
                setDownloadError(
                    formatClientError(
                        'File download failed. Please try again later.',
                        payload.message,
                        isDebug
                    )
                );
                return;
            }

            window.location.assign(payload.url);
        } catch (err) {
            setDownloadError(
                formatClientError(
                    'File download failed. Please try again later.',
                    err,
                    isDebug
                )
            );
        } finally {
            setDownloadingId(null);
        }
    };

    const handleBulkDownload = async () => {
        if (selectedIds.length === 0) return;
        setBulkDownloading(true);
        setDownloadError(null);

        try {
            const response = await fetch('/api/extranet/download/bulk-prepare', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': getCsrfToken(),
                },
                body: JSON.stringify({ ids: selectedIds, source: 'today' }),
            });

            const payload = (await response.json()) as {
                success?: boolean;
                url?: string;
                message?: string;
            };

            if (!response.ok || !payload.success || !payload.url) {
                setDownloadError(
                    formatClientError(
                        'Bulk download failed. Please try again later.',
                        payload.message,
                        isDebug
                    )
                );
                return;
            }

            setSelectedIds([]);
            window.location.assign(payload.url);
        } catch (err) {
            setDownloadError(
                formatClientError(
                    'Bulk download failed. Please try again later.',
                    err,
                    isDebug
                )
            );
        } finally {
            setBulkDownloading(false);
        }
    };

    const getExportData = () => {
        const headers = ['FOLDER / FILE NAME', 'TYPE', 'SIZE', 'CREATED', 'LAST UPDATED', 'STATUS'];
        const rows = contents.data.map((item) => [
            item.name,
            item.type,
            item.type === 'Folder' ? '—' : formatBytes(item.size),
            item.nse_created_at ? formatAsOnDateTime(item.nse_created_at) : '—',
            item.nse_modified_at ? formatAsOnDateTime(item.nse_modified_at) : '—',
            item.type === 'Folder' ? 'Directory' : item.is_downloaded ? 'Synced' : 'Available',
        ]);
        return { headers, rows };
    };

    const statusPill =
        !isSyncing && syncResult ? (
            <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                    syncResult.status === 'in_progress'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
            >
                <span
                    className={`w-1.5 h-1.5 rounded-full ${
                        syncResult.status === 'in_progress' ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                />
                {syncResult.message}
            </span>
        ) : null;

    return (
        <ExtranetPageShell
            segment={segUpper}
            scope={scope}
            activeView={scope}
            memberCode={memberCode}
            memberName={memberName}
            asOnDateTime={asOnDateTime}
            isSyncing={isSyncing}
            mockApi={mockApi}
            exportTitle={`${segUpper} ${scope.toUpperCase()} EXTRANET SUMMARY`}
            getExportData={getExportData}
            onScopeChange={(nextScope) =>
                navigateTo({ nextScope, nextFolder: '', nextSearch: '' })
            }
            statusRightSlot={statusPill}
        >
            <div>
                {/* Section Header + Search + Refresh Button (Matches Margins) */}
                <div className="flex flex-wrap justify-between items-center gap-3 mb-3">
                    <div className="flex flex-wrap items-center gap-3">
                        <h3 className="font-bold text-slate-800 text-sm uppercase flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-indigo-500" />
                            {segUpper} EXTRANET SUMMARY
                        </h3>

                        {folderParts.length > 0 && (
                            <nav className="flex items-center gap-1 text-xs font-medium text-slate-500">
                                <button
                                    type="button"
                                    onClick={() => navigateTo({ nextFolder: '', nextSearch: '' })}
                                    className="text-indigo-700 hover:underline font-semibold"
                                >
                                    Root
                                </button>
                                {folderParts.map((part, idx) => {
                                    const targetPath = folderParts.slice(0, idx + 1).join('/');
                                    return (
                                        <span key={targetPath} className="inline-flex items-center gap-1">
                                            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    navigateTo({
                                                        nextFolder: targetPath,
                                                        nextSearch: '',
                                                    })
                                                }
                                                className="hover:text-indigo-700 hover:underline text-slate-700"
                                            >
                                                {part}
                                            </button>
                                        </span>
                                    );
                                })}
                            </nav>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
                            <div className="relative">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={searchText}
                                    onChange={(e) => setSearchText(e.target.value)}
                                    placeholder="Search files..."
                                    className="pl-8 pr-2.5 h-8 text-xs border border-slate-300 rounded focus:outline-none focus:border-slate-500 w-44"
                                />
                            </div>
                            {filters.search && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="text-xs h-8 px-2"
                                    onClick={() => {
                                        setSearchText('');
                                        navigateTo({ nextSearch: '' });
                                    }}
                                >
                                    <X className="w-3.5 h-3.5" />
                                </Button>
                            )}
                        </form>

                        {selectedIds.length > 0 && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => void handleBulkDownload()}
                                disabled={bulkDownloading}
                                className="gap-1.5 text-xs h-8 bg-[#800000] hover:bg-[#600000] text-white"
                            >
                                <Download className="w-3.5 h-3.5" />
                                {bulkDownloading
                                    ? 'Creating ZIP...'
                                    : `Download ZIP (${selectedIds.length})`}
                            </Button>
                        )}

                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-1.5 text-xs h-8 bg-slate-50 hover:bg-slate-800 hover:text-white transition-colors"
                            onClick={() => void triggerSync()}
                            disabled={isSyncing}
                        >
                            <RefreshCcw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                            {isSyncing ? 'Refreshing...' : 'Refresh Data'}
                        </Button>
                    </div>
                </div>

                {/* Error Alert Banner */}
                {(syncError || downloadError || (!isSyncing && syncMeta.errorMessage)) && (
                    <div className="mb-3 px-4 py-2.5 rounded border border-red-200 bg-red-50 text-red-700 text-xs font-medium flex items-center justify-between">
                        <span>{downloadError || syncError || syncMeta.errorMessage}</span>
                        <button
                            type="button"
                            onClick={() => setDownloadError(null)}
                            className="text-red-500 hover:text-red-800"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                )}

                {/* Maroon Table (Exact Match to Margins Table Geometry & Header Cells) */}
                <div className="overflow-x-auto border border-slate-300 rounded shadow-sm">
                    <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-[#800000] text-white">
                            <tr>
                                <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold w-10">
                                    <input
                                        type="checkbox"
                                        checked={allFilesSelected}
                                        onChange={toggleSelectAll}
                                        disabled={downloadableIdsOnPage.length === 0}
                                        aria-label="Select all downloadable files"
                                    />
                                </th>
                                <th
                                    onClick={() => handleSort('name')}
                                    className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold cursor-pointer select-none"
                                >
                                    FOLDER / FILE NAME
                                    {filters.sort === 'name'
                                        ? filters.direction === 'asc'
                                            ? ' ▲'
                                            : ' ▼'
                                        : ''}
                                </th>
                                <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold w-24">
                                    TYPE
                                </th>
                                <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold w-28">
                                    SIZE
                                </th>
                                <th
                                    onClick={() => handleSort('nse_created_at')}
                                    className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold cursor-pointer select-none w-48"
                                >
                                    CREATED
                                    {filters.sort === 'nse_created_at'
                                        ? filters.direction === 'asc'
                                            ? ' ▲'
                                            : ' ▼'
                                        : ''}
                                </th>
                                <th
                                    onClick={() => handleSort('nse_modified_at')}
                                    className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold cursor-pointer select-none w-48"
                                >
                                    LAST UPDATED
                                    {filters.sort === 'nse_modified_at'
                                        ? filters.direction === 'asc'
                                            ? ' ▲'
                                            : ' ▼'
                                        : ''}
                                </th>
                                <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold bg-[#600000] w-32">
                                    ACTION
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {contents.data.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={7}
                                        className="text-center p-8 text-slate-500 font-medium"
                                    >
                                        {isSyncing
                                            ? `Fetching ${segUpper} extranet data...`
                                            : `No ${segUpper} extranet data available`}
                                    </td>
                                </tr>
                            ) : (
                                contents.data.map((item) => {
                                    const isFolder = item.type === 'Folder';
                                    const nextPath = folder ? `${folder}/${item.name}` : item.name;
                                    const isCsv = item.name.toLowerCase().includes('.csv');

                                    return (
                                        <tr
                                            key={item.id}
                                            className="hover:bg-slate-50 border-b border-slate-200"
                                        >
                                            <td className="border border-slate-300 px-3 py-2 text-center">
                                                {!isFolder && (
                                                    <input
                                                        type="checkbox"
                                                        checked={selectedIds.includes(item.id)}
                                                        onChange={() => toggleRow(item.id)}
                                                        aria-label={`Select ${item.name}`}
                                                    />
                                                )}
                                            </td>
                                            <td className="border border-slate-300 px-3 py-2">
                                                {isFolder ? (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            navigateTo({
                                                                nextFolder: nextPath,
                                                                nextSearch: '',
                                                            })
                                                        }
                                                        className="inline-flex items-center gap-2 font-semibold text-indigo-700 hover:underline"
                                                    >
                                                        <Folder className="w-4 h-4 fill-amber-300 text-amber-600 shrink-0" />
                                                        <span>{item.name}</span>
                                                    </button>
                                                ) : (
                                                    <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                                                        {isCsv ? (
                                                            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                                                        ) : (
                                                            <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                                                        )}
                                                        <span>{item.name}</span>
                                                        {item.is_downloaded && (
                                                            <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded font-semibold">
                                                                Synced
                                                            </span>
                                                        )}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="border border-slate-300 px-3 py-2 text-center font-medium text-slate-700">
                                                {item.type}
                                            </td>
                                            <td className="border border-slate-300 px-3 py-2 text-right font-semibold text-slate-800 tabular-nums">
                                                {isFolder ? '—' : formatBytes(item.size)}
                                            </td>
                                            <td className="border border-slate-300 px-3 py-2 text-center text-slate-600 tabular-nums">
                                                {item.nse_created_at
                                                    ? formatAsOnDateTime(item.nse_created_at)
                                                    : '—'}
                                            </td>
                                            <td className="border border-slate-300 px-3 py-2 text-center text-slate-600 tabular-nums">
                                                {item.nse_modified_at
                                                    ? formatAsOnDateTime(item.nse_modified_at)
                                                    : '—'}
                                            </td>
                                            <td className="border border-slate-300 px-3 py-2 text-center">
                                                {isFolder ? (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            navigateTo({
                                                                nextFolder: nextPath,
                                                                nextSearch: '',
                                                            })
                                                        }
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-600 hover:text-white border border-indigo-200 rounded transition-colors"
                                                    >
                                                        <Folder className="w-3.5 h-3.5" /> Open
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleSingleDownload(item)}
                                                        disabled={downloadingId === item.id}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-600 hover:text-white border border-indigo-200 rounded transition-colors disabled:opacity-60"
                                                    >
                                                        <Download className="w-3.5 h-3.5" />{' '}
                                                        {downloadingId === item.id
                                                            ? 'Preparing...'
                                                            : 'Download'}
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination (Exact Match to CmMargins.tsx) */}
                {contents.links && contents.links.length > 3 && (
                    <div className="flex flex-wrap items-center justify-end gap-1 mt-3 pb-2">
                        <div className="text-xs text-slate-500 mr-4">
                            Showing {contents.from ?? 0} to {contents.to ?? contents.data.length} of{' '}
                            {contents.total} results
                        </div>
                        {contents.links.map((link, index) => {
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
        </ExtranetPageShell>
    );
}
