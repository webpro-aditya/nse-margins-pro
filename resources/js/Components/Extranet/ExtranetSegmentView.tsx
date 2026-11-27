import { Head, Link, router } from '@inertiajs/react';
import { FormEvent, useMemo, useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/Components/ui/button';
import { useExtranetSync } from '@/Hooks/useExtranetSync';
import { formatAsOnDateTime } from '@/lib/utils';
import {
    Archive,
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    ChevronRight,
    Download,
    FileSpreadsheet,
    FileText,
    Folder,
    FolderDown,
    History,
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

const SEGMENT_TITLES: Record<string, string> = {
    CM: 'Cash Market',
    FO: 'Futures & Options',
    CD: 'Currency Derivatives',
    CO: 'Commodity Derivatives',
};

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
    memberCode = '',
    contents,
    filters,
    syncMeta,
    mockApi,
}: ExtranetSegmentPageProps) {
    const segUpper = (segment || 'CM').toUpperCase();
    const segLower = segUpper.toLowerCase();
    const segmentTitle = SEGMENT_TITLES[segUpper] ?? segUpper;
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

    const latestModifiedTimestamp = useMemo(() => {
        const firstModified = contents.data.find((item) => Boolean(item.nse_modified_at))?.nse_modified_at;
        return firstModified ? formatAsOnDateTime(firstModified) : null;
    }, [contents.data]);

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
                setDownloadError(payload.message || 'Failed to prepare file download.');
                return;
            }

            window.location.assign(payload.url);
        } catch (err) {
            setDownloadError(err instanceof Error ? err.message : 'Download preparation failed.');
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
                setDownloadError(payload.message || 'Bulk ZIP download failed.');
                return;
            }

            setSelectedIds([]);
            window.location.assign(payload.url);
        } catch (err) {
            setDownloadError(err instanceof Error ? err.message : 'Bulk ZIP preparation failed.');
        } finally {
            setBulkDownloading(false);
        }
    };

    const renderSortIcon = (col: string) => {
        if (filters.sort !== col) {
            return <ArrowUpDown className="w-3 h-3 text-white/70" />;
        }
        return filters.direction === 'asc' ? (
            <ArrowUp className="w-3 h-3 text-white" />
        ) : (
            <ArrowDown className="w-3 h-3 text-white" />
        );
    };

    return (
        <DashboardLayout header={`EXTRANET - ${segUpper}`}>
            <Head title={`${segUpper} Extranet`} />

            <div className="p-6 max-w-[1500px] mx-auto space-y-6">
                {/* 1. Member / Segment Header Card (Matches Margins Design) */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-4 rounded border border-slate-200 shadow-sm gap-4">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-700 shrink-0">
                            <FolderDown className="h-6 w-6" />
                        </div>
                        <div>
                            <div className="flex items-center gap-3 flex-wrap">
                                <h1 className="text-xl font-bold text-slate-800">
                                    NSE EXTRANET — {segmentTitle.toUpperCase()}
                                    {memberCode ? ` (${memberCode})` : ''}
                                </h1>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
                                    <span
                                        className={`w-2 h-2 rounded-full ${
                                            isSyncing ? 'bg-indigo-500 animate-ping' : 'bg-emerald-500 animate-pulse'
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
                                Segment: {segUpper} ({segmentTitle}) &nbsp;|&nbsp; Scope:{' '}
                                {scope === 'member' ? 'Member' : 'Common'} &nbsp;|&nbsp; Last Synced:{' '}
                                {syncResult?.lastSynced || syncMeta.lastSynced || latestModifiedTimestamp || 'Never'}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Link
                            href={`/extranet/archives?scope=${scope}&segment=${segUpper}`}
                            className="inline-flex items-center gap-1.5 border border-slate-300 rounded px-3 py-1.5 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors"
                        >
                            <Archive className="w-3.5 h-3.5 text-slate-600" />
                            <span>Archives</span>
                        </Link>
                        <Link
                            href={`/extranet/logs?scope=${scope}&segment=${segUpper}`}
                            className="inline-flex items-center gap-1.5 border border-slate-300 rounded px-3 py-1.5 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors"
                        >
                            <History className="w-3.5 h-3.5 text-slate-600" />
                            <span>Sync Logs</span>
                        </Link>
                    </div>
                </div>

                {/* 2. Main Extranet Explorer Card (Matches Margins Data Card) */}
                <div className="bg-white border border-slate-200 shadow-sm p-5 rounded space-y-6">
                    {/* Scope Radio Selector Strip */}
                    <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-wrap items-center gap-6 text-sm font-semibold text-slate-700">
                            <span className="text-slate-500 uppercase text-xs tracking-wider">
                                Extranet Scope:
                            </span>
                            <label className="flex items-center gap-2 cursor-pointer hover:text-indigo-600 transition-colors">
                                <input
                                    type="radio"
                                    name="extranetScope"
                                    checked={scope === 'member'}
                                    onChange={() =>
                                        navigateTo({
                                            nextScope: 'member',
                                            nextFolder: '',
                                            nextSearch: '',
                                        })
                                    }
                                    className="text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                                />
                                Member Folder
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer hover:text-indigo-600 transition-colors">
                                <input
                                    type="radio"
                                    name="extranetScope"
                                    checked={scope === 'common'}
                                    onChange={() =>
                                        navigateTo({
                                            nextScope: 'common',
                                            nextFolder: '',
                                            nextSearch: '',
                                        })
                                    }
                                    className="text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                                />
                                Common Folder
                            </label>
                        </div>

                        {!isSyncing && syncResult && (
                            <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                    syncResult.status === 'in_progress'
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                            >
                                <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                        syncResult.status === 'in_progress'
                                            ? 'bg-amber-500'
                                            : 'bg-emerald-500'
                                    }`}
                                />
                                {syncResult.message}
                            </span>
                        )}
                    </div>

                    {/* Directory Header + Search + Refresh Controls */}
                    <div className="space-y-3">
                        <div className="flex flex-wrap justify-between items-center gap-3">
                            <h3 className="font-bold text-slate-800 text-sm uppercase flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-indigo-500" />
                                {segUpper} EXTRANET DIRECTORY ({scope.toUpperCase()})
                            </h3>

                            <div className="flex flex-wrap items-center gap-2">
                                <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
                                    <div className="relative">
                                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                        <input
                                            type="text"
                                            value={searchText}
                                            onChange={(e) => setSearchText(e.target.value)}
                                            placeholder="Search files or folders..."
                                            className="pl-8 pr-3 h-8 text-xs border border-slate-300 rounded focus:outline-none focus:border-[#800000] w-52"
                                        />
                                    </div>
                                    <Button
                                        type="submit"
                                        variant="outline"
                                        size="sm"
                                        className="text-xs h-8 bg-slate-50 hover:bg-slate-800 hover:text-white transition-colors"
                                    >
                                        Search
                                    </Button>
                                    {filters.search && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="text-xs h-8 gap-1"
                                            onClick={() => {
                                                setSearchText('');
                                                navigateTo({ nextSearch: '' });
                                            }}
                                        >
                                            <X className="w-3 h-3" />
                                            Clear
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

                        {/* Folder Breadcrumb Strip */}
                        <nav className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded px-3 py-1.5 flex-wrap">
                            <button
                                type="button"
                                onClick={() => navigateTo({ nextFolder: '', nextSearch: '' })}
                                className="text-[#800000] hover:underline uppercase"
                            >
                                {scope} / {segUpper}
                            </button>
                            {folderParts.map((part, idx) => {
                                const targetPath = folderParts.slice(0, idx + 1).join('/');
                                return (
                                    <span key={targetPath} className="inline-flex items-center gap-1">
                                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                                        <button
                                            type="button"
                                            onClick={() =>
                                                navigateTo({ nextFolder: targetPath, nextSearch: '' })
                                            }
                                            className="hover:text-[#800000] hover:underline text-slate-800"
                                        >
                                            {part}
                                        </button>
                                    </span>
                                );
                            })}
                        </nav>

                        {/* Error Alert */}
                        {(syncError || downloadError || (!isSyncing && syncMeta.errorMessage)) && (
                            <div className="px-4 py-2.5 rounded border border-red-200 bg-red-50 text-red-700 text-xs font-medium flex items-center justify-between">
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

                        {/* Maroon Headered Table (Matches Margins Tables) */}
                        <div className="overflow-x-auto border border-slate-300 rounded shadow-sm">
                            <table className="w-full text-xs text-left border-collapse">
                                <thead className="bg-[#800000] text-white">
                                    <tr>
                                        <th className="border border-slate-400 px-2.5 py-2.5 text-center w-10">
                                            <input
                                                type="checkbox"
                                                checked={allFilesSelected}
                                                onChange={toggleSelectAll}
                                                disabled={downloadableIdsOnPage.length === 0}
                                                aria-label="Select all downloadable files"
                                            />
                                        </th>
                                        <th className="border border-slate-400 px-3 py-2.5 text-left font-semibold text-[11px] uppercase">
                                            <button
                                                type="button"
                                                onClick={() => handleSort('name')}
                                                className="inline-flex items-center gap-1.5 hover:underline"
                                            >
                                                <span>Folder / File Name</span>
                                                {renderSortIcon('name')}
                                            </button>
                                        </th>
                                        <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] uppercase w-24">
                                            Type
                                        </th>
                                        <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] uppercase w-28">
                                            Size
                                        </th>
                                        <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] uppercase w-48">
                                            <button
                                                type="button"
                                                onClick={() => handleSort('nse_created_at')}
                                                className="inline-flex items-center gap-1.5 hover:underline"
                                            >
                                                <span>Created</span>
                                                {renderSortIcon('nse_created_at')}
                                            </button>
                                        </th>
                                        <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] uppercase w-48">
                                            <button
                                                type="button"
                                                onClick={() => handleSort('nse_modified_at')}
                                                className="inline-flex items-center gap-1.5 hover:underline"
                                            >
                                                <span>Last Updated</span>
                                                {renderSortIcon('nse_modified_at')}
                                            </button>
                                        </th>
                                        <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] uppercase w-32 bg-[#600000]">
                                            Action
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {contents.data.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={7}
                                                className="text-center p-8 text-slate-500 font-medium bg-slate-50/50"
                                            >
                                                {isSyncing
                                                    ? `Syncing ${segUpper} directory from NSE Extranet...`
                                                    : `No ${segUpper} Extranet files or folders found${
                                                          folder ? ` in ${folder}` : ''
                                                      }. Click "Refresh Data" to sync.`}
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
                                                    className="hover:bg-slate-50 border-b border-slate-200 transition-colors"
                                                >
                                                    <td className="border border-slate-300 px-2.5 py-2 text-center">
                                                        {!isFolder && (
                                                            <input
                                                                type="checkbox"
                                                                checked={selectedIds.includes(item.id)}
                                                                onChange={() => toggleRow(item.id)}
                                                                aria-label={`Select ${item.name}`}
                                                            />
                                                        )}
                                                    </td>
                                                    <td className="border border-slate-300 px-3 py-2 font-medium text-slate-800">
                                                        {isFolder ? (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    navigateTo({
                                                                        nextFolder: nextPath,
                                                                        nextSearch: '',
                                                                    })
                                                                }
                                                                className="inline-flex items-center gap-2 text-indigo-700 hover:text-[#800000] hover:underline font-bold"
                                                            >
                                                                <Folder className="w-4 h-4 fill-amber-300 text-amber-600 shrink-0" />
                                                                <span>{item.name}</span>
                                                            </button>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-2">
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
                                                    <td className="border border-slate-300 px-3 py-2 text-center">
                                                        <span
                                                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                                                isFolder
                                                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                                                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                                                            }`}
                                                        >
                                                            {item.type}
                                                        </span>
                                                    </td>
                                                    <td className="border border-slate-300 px-3 py-2 text-right tabular-nums text-slate-700">
                                                        {isFolder ? '—' : formatBytes(item.size)}
                                                    </td>
                                                    <td className="border border-slate-300 px-3 py-2 text-center tabular-nums text-slate-600">
                                                        {item.nse_created_at
                                                            ? formatAsOnDateTime(item.nse_created_at)
                                                            : '—'}
                                                    </td>
                                                    <td className="border border-slate-300 px-3 py-2 text-center tabular-nums text-slate-600">
                                                        {item.nse_modified_at
                                                            ? formatAsOnDateTime(item.nse_modified_at)
                                                            : '—'}
                                                    </td>
                                                    <td className="border border-slate-300 px-3 py-1.5 text-center">
                                                        {isFolder ? (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    navigateTo({
                                                                        nextFolder: nextPath,
                                                                        nextSearch: '',
                                                                    })
                                                                }
                                                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-600 hover:text-white border border-amber-200 rounded transition-colors"
                                                            >
                                                                <Folder className="w-3.5 h-3.5" />
                                                                Open
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={() => void handleSingleDownload(item)}
                                                                disabled={downloadingId === item.id}
                                                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-600 hover:text-white border border-indigo-200 rounded transition-colors disabled:opacity-60"
                                                            >
                                                                <Download className="w-3.5 h-3.5" />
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

                        {/* Margins-Style Pagination */}
                        {contents.last_page > 1 && contents.links.length > 3 && (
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
                </div>
            </div>
        </DashboardLayout>
    );
}
