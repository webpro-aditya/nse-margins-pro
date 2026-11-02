import React, { useState, useEffect } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router } from '@inertiajs/react';
import { Button } from '@/Components/ui/button';
import { RefreshCcw, User, Eye } from 'lucide-react';
import ExportButtons from '@/Components/ExportButtons';
import SettlementDetailModal from '@/Components/SettlementDetailModal';
import SecurityDetailModal from '@/Components/SecurityDetailModal';
import { formatAsOnDateTime } from '@/lib/utils';
import '@/echo';

interface SlbMarginsProps {
    data?: any;
    tmMargins?: any;
    cmMargins?: any;
    cliMargins?: any;
    securityMargins?: any;
    settlementMargins?: any;
    segment: string;
    error?: string;
}

export default function SlbMargins({
    data: initialData,
    tmMargins: initialTm = [],
    cmMargins: initialCm = [],
    cliMargins: initialCli = [],
    securityMargins: initialSec = [],
    settlementMargins: initialSet = [],
    segment,
    error
}: SlbMarginsProps) {
    const [viewMode, setViewMode] = useState<'total' | 'settlement' | 'security'>('total');

    // Safely extract the data array if the prop is a paginator object
    const extractData = (prop: any) => prop?.data ? prop.data : (Array.isArray(prop) ? prop : []);

    const [tmData, setTmData] = useState<any[]>(extractData(initialTm).length > 0 ? extractData(initialTm) : extractData(initialData));
    const [secData, setSecData] = useState<any[]>(extractData(initialSec));
    const [setData, setSetData] = useState<any[]>(extractData(initialSet));
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [selectedSettlement, setSelectedSettlement] = useState<any | null>(null);
    const [isSettlementModalOpen, setIsSettlementModalOpen] = useState(false);
    const [selectedSecurity, setSelectedSecurity] = useState<any | null>(null);
    const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);

    const handleOpenSettlementModal = (row: any) => {
        setSelectedSettlement(row);
        setIsSettlementModalOpen(true);
    };

    const handleCloseSettlementModal = () => {
        setIsSettlementModalOpen(false);
        setSelectedSettlement(null);
    };

    const handleOpenSecurityModal = (row: any) => {
        setSelectedSecurity(row);
        setIsSecurityModalOpen(true);
    };

    const handleCloseSecurityModal = () => {
        setIsSecurityModalOpen(false);
        setSelectedSecurity(null);
    };

    // Sync state with props when pagination links are clicked and props change
    useEffect(() => {
        setTmData(extractData(initialTm).length > 0 ? extractData(initialTm) : extractData(initialData));
    }, [initialTm, initialData]);

    useEffect(() => {
        setSecData(extractData(initialSec));
    }, [initialSec]);

    useEffect(() => {
        setSetData(extractData(initialSet));
    }, [initialSet]);

    const renderPagination = (paginator: any) => {
        if (!paginator || !paginator.links || paginator.links.length <= 3) return null;
        return (
            <div className="flex flex-wrap items-center justify-end gap-1 mt-3 pb-2">
                <div className="text-xs text-slate-500 mr-4">
                    Showing {paginator.from || 0} to {paginator.to || 0} of {paginator.total || 0} results
                </div>
                {paginator.links.map((link: any, index: number) => {
                    const label = link.label.replace('&laquo;', '«').replace('&raquo;', '»');
                    return (
                        <button
                            key={index}
                            onClick={() => link.url && router.visit(link.url, { preserveScroll: true, preserveState: true })}
                            disabled={!link.url}
                            className={`px-3 py-1.5 text-xs border rounded transition-colors ${link.active ? 'bg-[#800000] text-white border-[#800000]' : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-300'} ${!link.url ? 'opacity-40 cursor-not-allowed' : ''}`}
                            dangerouslySetInnerHTML={{ __html: label }}
                        />
                    );
                })}
            </div>
        );
    };

    useEffect(() => {
        if (window.Echo) {
            window.Echo.private('margins')
                .listen('MarginDataUpdated', (e: any) => {
                    const eventSegment = (e.dashboardData?.segment || e.segment || '').toLowerCase();
                    if (eventSegment && eventSegment !== (segment || 'slb').toLowerCase()) return;

                    router.reload({
                        only: ['tmMargins', 'securityMargins', 'settlementMargins', 'cmMargins', 'data'],
                        preserveScroll: true,
                        preserveState: true,
                        onSuccess: (page: any) => {
                            if (page.props.tmMargins) setTmData(extractData(page.props.tmMargins));
                            if (page.props.securityMargins) setSecData(extractData(page.props.securityMargins));
                            if (page.props.settlementMargins) setSetData(extractData(page.props.settlementMargins));
                            setIsRefreshing(false);
                        }
                    });
                });
        }

        return () => {
            if (window.Echo) {
                window.Echo.leave('margins');
            }
        };
    }, [segment]);

    // Background Auto-Refresh effect: polls every 30s during active browser session
    useEffect(() => {
        let isMounted = true;

        const intervalId = setInterval(async () => {
            if (document.visibilityState === 'visible' && !isRefreshing) {
                try {
                    let refreshType = 'tm';
                    if (viewMode === 'total') {
                        refreshType = 'tm';
                    } else if (viewMode === 'settlement') {
                        refreshType = 'settlement';
                    } else if (viewMode === 'security') {
                        refreshType = 'security';
                    }

                    await fetch('/api/margins/refresh', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Accept': 'application/json',
                            'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || ''
                        },
                        body: JSON.stringify({
                            type: refreshType,
                            segment: 'slb'
                        })
                    });

                    if (isMounted) {
                        router.reload({
                            only: ['tmMargins', 'securityMargins', 'settlementMargins', 'data'],
                            preserveScroll: true,
                            preserveState: true,
                            onSuccess: (page: any) => {
                                if (page.props.tmMargins) setTmData(extractData(page.props.tmMargins));
                                if (page.props.securityMargins) setSecData(extractData(page.props.securityMargins));
                                if (page.props.settlementMargins) setSetData(extractData(page.props.settlementMargins));
                            }
                        });
                    }
                } catch (err) {
                    console.debug('Background margin poll check (SLB):', err);
                }
            }
        }, 30000);

        return () => {
            isMounted = false;
            clearInterval(intervalId);
        };
    }, [segment, viewMode, isRefreshing]);

    const handleRefresh = async () => {
        setIsRefreshing(true);
        try {
            await fetch('/api/margins/refresh', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || ''
                },
                body: JSON.stringify({
                    type: viewMode === 'total' ? 'tm' : viewMode,
                    segment: 'slb'
                })
            });
            
            router.reload({
                only: ['tmMargins', 'securityMargins', 'settlementMargins', 'data'],
                preserveScroll: true,
                preserveState: true,
                onSuccess: (page: any) => {
                    if (page.props.tmMargins) setTmData(extractData(page.props.tmMargins));
                    if (page.props.securityMargins) setSecData(extractData(page.props.securityMargins));
                    if (page.props.settlementMargins) setSetData(extractData(page.props.settlementMargins));
                },
                onFinish: () => {
                    setIsRefreshing(false);
                }
            });
            
        } catch (error) {
            console.error('Failed to refresh data:', error);
            setIsRefreshing(false);
        }
    };

    const headerTmCode = tmData?.[0]?.tm_cp_code || setData?.[0]?.tm_cp_code || secData?.[0]?.tm_cp_code || '90377';
    const headerTmName = tmData?.[0]?.tm_cp_name || 'ACME CAPITAL MARKET LTD';
    const latestTimestamp = viewMode === 'settlement'
        ? (setData?.[0]?.updated_at || tmData?.[0]?.updated_at)
        : (viewMode === 'security'
            ? (secData?.[0]?.updated_at || tmData?.[0]?.updated_at)
            : tmData?.[0]?.updated_at);
    const asOnDateTime = formatAsOnDateTime(latestTimestamp);

    const getExportData = () => {
        if (viewMode === 'total') {
            const headers = [
                'TM CODE',
                'TM NAME',
                'TM CASH (A)',
                'TM NON-CASH (B)',
                'EFFECTIVE DEPOSIT (C)',
                'MARGIN ON FIRST LEG (N)',
                'MARGIN ON REVERSE LEG (O)',
                'PROP MARGIN (D=N+O)',
                'CLI MARGIN > 90% (E)',
                'NON-CASH BEN TM (F)',
                'TOTAL MARGIN (H=D+E-F)',
                'UTILISATION %',
                'APPROX. AVAILABLE MARGIN'
            ];
            const rows = (tmData || []).map(row => [
                row.tm_cp_code || '',
                row.tm_cp_name || '',
                row.cash_collateral ?? 0,
                row.non_cash_collateral ?? 0,
                row.effective_deposit ?? 0,
                row.first_leg_margin ?? 0,
                row.reverse_leg_margin ?? 0,
                row.prop_margin ?? 0,
                row.cli_margin ?? 0,
                row.non_cash_ben_tm ?? 0,
                row.total_margin ?? 0,
                `${row.utilization ?? 0}%`,
                (row.effective_deposit || 0) - (row.total_margin || 0)
            ]);
            return { headers, rows };
        } else if (viewMode === 'settlement') {
            const headers = ['TM CODE', 'CLIENT CODE', 'SETTLEMENT NO.', 'BUY MARGIN', 'SELL MARGIN', 'LEND FEE', 'TOTAL MARGINS'];
            const rows = (setData || []).map(row => [
                row.tm_cp_code || '',
                row.cli_code || '',
                row.settlement_typ_no || '',
                row.buy_margin ?? 0,
                row.sell_margin ?? 0,
                row.lend_fee ?? 0,
                row.total_margins ?? 0,
            ]);
            return { headers, rows };
        } else {
            const headers = ['TM CODE', 'CLIENT CODE', 'SETTLEMENT NO.', 'SYMBOL & SERIES', 'BUY QTY', 'BUY MARGIN', 'SELL QTY', 'SELL MARGIN', 'OBLIGATION', 'LEND FEE', 'TOTAL MARGIN'];
            const rows = (secData || []).map(row => [
                row.tm_cp_code || '',
                row.cli_code || '',
                row.settlement_typ_no || '',
                row.symb_ser || '',
                row.buy_qty ?? 0,
                row.buy_margin ?? 0,
                row.sell_qty ?? 0,
                row.sell_margin ?? 0,
                row.obligation ?? 0,
                row.lend_fee ?? 0,
                row.total_margin ?? 0,
            ]);
            return { headers, rows };
        }
    };

    return (
        <DashboardLayout header="RISK MANAGEMENT - SLB">
            <Head title="SLB Margins" />

            <div className="p-6 max-w-[1500px] mx-auto space-y-6">

                {/* 1. Member / Header Information */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-4 rounded border border-slate-200 shadow-sm">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-700">
                            <User className="h-6 w-6" />
                        </div>
                        <div>
                            <div className="flex items-center gap-3">
                                <h1 className="text-xl font-bold text-slate-800">
                                    {headerTmName} ({headerTmCode})
                                </h1>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                    Live Sync Active
                                </span>
                            </div>
                            <p className="text-sm text-slate-500 mt-1 font-medium">
                                Segment: SLB &nbsp;|&nbsp; As-on Date/Time: {asOnDateTime}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-col gap-3 mt-4 sm:mt-0">
                        <div className="flex gap-4">
                            <select className="border border-slate-300 rounded px-4 py-1.5 bg-white text-xs font-bold text-slate-700">
                                <option>MARGINS</option>
                            </select>
                            <select className="border border-slate-300 rounded px-4 py-1.5 bg-white text-slate-700 text-xs font-bold">
                                <option>COLLATERALS</option>
                            </select>
                        </div>
                        <ExportButtons
                            getData={getExportData}
                            title={`SLB ${viewMode.toUpperCase()} MARGINS`}
                            segment="SLB"
                            memberCode={headerTmCode}
                        />
                    </div>
                </div>

                <div className="bg-white border border-slate-200 shadow-sm p-5 rounded space-y-6">

                    {/* View Modes Selection */}
                    <div className="border-b border-slate-200 pb-4">
                        <div className="flex items-center gap-6 text-sm font-semibold text-slate-700">
                            <span className="text-slate-500 uppercase text-xs tracking-wider">Margin Type / View:</span>
                            <label className="flex items-center gap-2 cursor-pointer hover:text-indigo-600 transition-colors">
                                <input
                                    type="radio"
                                    name="viewMode"
                                    checked={viewMode === 'total'}
                                    onChange={() => setViewMode('total')}
                                    className="text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                                />
                                Total Margins
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer hover:text-indigo-600 transition-colors">
                                <input
                                    type="radio"
                                    name="viewMode"
                                    checked={viewMode === 'settlement'}
                                    onChange={() => setViewMode('settlement')}
                                    className="text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                                />
                                Settlement Level Margins
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer hover:text-indigo-600 transition-colors">
                                <input
                                    type="radio"
                                    name="viewMode"
                                    checked={viewMode === 'security'}
                                    onChange={() => setViewMode('security')}
                                    className="text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                                />
                                Security Margins
                            </label>
                        </div>
                    </div>

                    {/* 2. Margin Summary (Always shown or shown on 'total') */}
                    <div>
                        <div className="flex justify-between items-center mb-3">
                            <h3 className="font-bold text-slate-800 text-sm uppercase flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-indigo-500"></span>
                                SLB MARGIN SUMMARY
                            </h3>
                            <Button
                                variant="outline"
                                size="sm"
                                className="gap-1.5 text-xs h-8 bg-slate-50 hover:bg-slate-800 hover:text-white transition-colors"
                                onClick={handleRefresh}
                                disabled={isRefreshing}
                            >
                                <RefreshCcw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} /> {isRefreshing ? 'Refreshing...' : 'Refresh Data'}
                            </Button>
                        </div>

                        <div className="overflow-x-auto border border-slate-300 rounded shadow-sm">
                            <table className="w-full text-xs text-left border-collapse">
                                <thead className="bg-[#800000] text-white">
                                    <tr>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">TM CODE</th>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">TM NAME</th>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">TM CASH (A)</th>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">TM NON-CASH (B)</th>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">TM/CP EFFECTIVE DEPOSIT (C=A+MIN(A,B))</th>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">MARGIN ON FIRST LEG (N)</th>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">MARGIN ON REVERSE LEG (O)</th>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">TM PROP / CP MARGINS (D=N+O)</th>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">CLI MARGINS &gt; 90% (E)</th>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">NON-CASH BENEFIT FROM TM EXCESS CASH (F)</th>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">TOTAL MARGINS (H=D+E-F)</th>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold">TM MARGIN UTILISATION [H/C]</th>
                                        <th className="border border-slate-400 px-2 py-2 text-center text-[10px] leading-tight font-semibold bg-[#600000]">APPROX. AVAILABLE MARGIN</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {tmData && tmData.length > 0 ? tmData.map((row, i) => {
                                        const approxAvailable = (row.effective_deposit || 0) - (row.total_margin || 0);
                                        return (
                                            <tr key={i} className="hover:bg-slate-50 border-b border-slate-200">
                                                <td className="border border-slate-300 px-3 py-2 text-center">{row.tm_cp_code}</td>
                                                <td className="border border-slate-300 px-3 py-2">{row.tm_cp_name}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right">₹{Number(row.cash_collateral)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right">₹{Number(row.non_cash_collateral)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right font-semibold text-slate-800">₹{Number(row.effective_deposit)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right text-indigo-700">₹{Number(row.first_leg_margin)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right text-indigo-700">₹{Number(row.reverse_leg_margin)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right font-semibold">₹{Number(row.prop_margin)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right">₹{Number(row.cli_margin)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right">₹{Number(row.non_cash_ben_tm)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right font-bold text-indigo-700">₹{Number(row.total_margin)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right font-bold">{row.utilization}%</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right font-bold text-green-700 bg-green-50/30">₹{Number(approxAvailable)?.toLocaleString()}</td>
                                            </tr>
                                        );
                                    }) : (
                                        <tr>
                                            <td colSpan={13} className="text-center p-8 text-slate-500 font-medium">No SLB margin data available</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        {renderPagination(initialTm)}
                    </div>

                    {/* 3. Settlement-Level Information (when viewMode is 'settlement') */}
                    {viewMode === 'settlement' && (
                        <div className="pt-2 animate-in fade-in slide-in-from-bottom-2 duration-300">
                            <div className="flex justify-between items-center mb-3">
                                <h3 className="font-bold text-slate-800 text-sm uppercase flex items-center gap-2">
                                    <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                                    SLB SETTLEMENT-LEVEL INFORMATION
                                </h3>
                                <span className="text-[11px] text-slate-500 font-medium">
                                    💡 Click any row or "View" to view underlying scrip breakdown
                                </span>
                            </div>
                            <div className="overflow-x-auto border border-slate-300 rounded shadow-sm">
                                <table className="w-full text-xs text-left border-collapse">
                                    <thead className="bg-[#800000] text-white">
                                        <tr>
                                            <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] leading-tight">TM CODE</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] leading-tight">CLIENT CODE</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] leading-tight">SETTLEMENT TYPE & NUMBER</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] leading-tight">BUY MARGIN</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] leading-tight">SELL MARGIN</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] leading-tight">LEND FEE</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] leading-tight">TOTAL SETTLEMENT-LEVEL MARGIN</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] leading-tight">ACTION</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {setData && setData.length > 0 ? setData.map((row, i) => (
                                            <tr
                                                key={i}
                                                onClick={() => handleOpenSettlementModal(row)}
                                                className="hover:bg-amber-100/50 cursor-pointer border-b border-slate-200 transition-colors group"
                                                title="Click to view underlying securities details"
                                            >
                                                <td className="border border-slate-300 px-4 py-2.5 text-center font-medium">{row.tm_cp_code}</td>
                                                <td className="border border-slate-300 px-4 py-2.5 text-center font-bold text-slate-800">{row.cli_code || '-'}</td>
                                                <td className="border border-slate-300 px-4 py-2.5 text-center font-bold text-slate-700">{row.settlement_typ_no}</td>
                                                <td className="border border-slate-300 px-4 py-2.5 text-right">₹{Number(row.buy_margin)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-4 py-2.5 text-right">₹{Number(row.sell_margin)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-4 py-2.5 text-right">₹{Number(row.lend_fee)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-4 py-2.5 text-right font-bold text-indigo-700">₹{Number(row.total_margins)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-center" onClick={(e) => { e.stopPropagation(); handleOpenSettlementModal(row); }}>
                                                    <button
                                                        type="button"
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-600 hover:text-white border border-indigo-200 rounded transition-colors"
                                                    >
                                                        <Eye className="w-3.5 h-3.5" /> View
                                                    </button>
                                                </td>
                                            </tr>
                                        )) : (
                                            <tr>
                                                <td colSpan={8} className="text-center p-8 text-slate-500 font-medium">No SLB settlement level margin data available</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            {renderPagination(initialSet)}
                        </div>
                    )}

                    {/* 4. Security-Level Margin Details (when viewMode is 'security') */}
                    {viewMode === 'security' && (
                        <div className="pt-2 animate-in fade-in slide-in-from-bottom-2 duration-300">
                            <div className="flex justify-between items-center mb-3">
                                <h3 className="font-bold text-slate-800 text-sm uppercase flex items-center gap-2">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                                    SLB SECURITY-LEVEL MARGIN DETAILS
                                </h3>
                                <span className="text-[11px] text-slate-500 font-medium">
                                    💡 Click any row or "View" to inspect full buy/sell, execution prices & margin details
                                </span>
                            </div>
                            <div className="overflow-x-auto border border-slate-300 rounded shadow-sm">
                                <table className="w-full text-xs text-left border-collapse">
                                    <thead className="bg-[#800000] text-white">
                                        <tr>
                                            <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] leading-tight">TM CODE</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] leading-tight">CLIENT CODE</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] leading-tight">SETTLEMENT TYPE & NO.</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] leading-tight">SYMBOL & SERIES</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] leading-tight">BUY QTY</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] leading-tight">BUY MARGIN</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] leading-tight">SELL QTY</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] leading-tight">SELL MARGIN</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] leading-tight">OBLIGATION</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] leading-tight">LEND FEE</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-right font-semibold text-[11px] leading-tight">TOTAL MARGIN</th>
                                            <th className="border border-slate-400 px-3 py-2.5 text-center font-semibold text-[11px] leading-tight">ACTION</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {secData && secData.length > 0 ? secData.map((row, i) => (
                                            <tr
                                                key={i}
                                                onClick={() => handleOpenSecurityModal(row)}
                                                className="hover:bg-emerald-100/50 cursor-pointer border-b border-slate-200 transition-colors group"
                                                title="Click to view complete security & trade details"
                                            >
                                                <td className="border border-slate-300 px-3 py-2 text-center font-medium">{row.tm_cp_code}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-center font-bold text-slate-800">{row.cli_code || '-'}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-center">{row.settlement_typ_no}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-center font-bold text-slate-700 bg-slate-50">{row.symb_ser}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right">{Number(row.buy_qty)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right">₹{Number(row.buy_margin)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right">{Number(row.sell_qty)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right">₹{Number(row.sell_margin)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right">₹{Number(row.obligation)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right">₹{Number(row.lend_fee)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-3 py-2 text-right font-bold text-indigo-700">₹{Number(row.total_margin)?.toLocaleString()}</td>
                                                <td className="border border-slate-300 px-2 py-1.5 text-center" onClick={(e) => { e.stopPropagation(); handleOpenSecurityModal(row); }}>
                                                    <button
                                                        type="button"
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-600 hover:text-white border border-emerald-200 rounded transition-colors"
                                                    >
                                                        <Eye className="w-3.5 h-3.5" /> View
                                                    </button>
                                                </td>
                                            </tr>
                                        )) : (
                                            <tr>
                                                <td colSpan={12} className="text-center p-8 text-slate-500 font-medium">No SLB security margin data available</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            {renderPagination(initialSec)}
                        </div>
                    )}

                </div>
            </div>

            {/* Modal for Settlement Details */}
            <SettlementDetailModal
                isOpen={isSettlementModalOpen}
                onClose={handleCloseSettlementModal}
                settlement={selectedSettlement}
                segment="slb"
            />

            {/* Modal for Security Details */}
            <SecurityDetailModal
                isOpen={isSecurityModalOpen}
                onClose={handleCloseSecurityModal}
                security={selectedSecurity}
                segment="slb"
            />
        </DashboardLayout>
    );
}
