import React, { useState, useEffect } from 'react';
import { Head, router } from '@inertiajs/react';
import V2Layout from '@/Layouts/V2Layout';
import { Card, CardContent, CardHeader, CardTitle } from '@/Components/ui/card';
import { Button } from '@/Components/ui/button';
import { Badge } from '@/Components/ui/badge';
import { RefreshCcw, DownloadCloud, AlertTriangle, Layers, User, Eye } from 'lucide-react';
import ExportButtons from '@/Components/ExportButtons';
import SettlementDetailModal from '@/Components/SettlementDetailModal';
import SecurityDetailModal from '@/Components/SecurityDetailModal';
import { formatAsOnDateTime } from '@/lib/utils';
import '@/echo';

interface ListingV2Props {
    data?: any;
    tmMargins?: any;
    cmMargins?: any;
    cliMargins?: any;
    securityMargins?: any;
    settlementMargins?: any;
    segment: string;
    error?: string;
}

export default function ListingV2({
    data: initialData,
    tmMargins: initialTm = [],
    cmMargins: initialCm = [],
    cliMargins: initialCli = [],
    securityMargins: initialSec = [],
    settlementMargins: initialSet = [],
    segment,
    error
}: ListingV2Props) {
    const seg = (segment || 'cm').toLowerCase();

    // View modes for CM, FO & CO
    const [cmView, setCmView] = useState<'total' | 'settlement' | 'security'>('total');
    const [foView, setFoView] = useState<'summary' | 'prop_breakup' | 'cli_margins'>('summary');
    const [coView, setCoView] = useState<'summary' | 'prop_breakup' | 'cli_margins'>('summary');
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

    // Safe extraction helper
    const extractData = (prop: any) => prop?.data ? prop.data : (Array.isArray(prop) ? prop : []);

    const [tmData, setTmData] = useState<any[]>(extractData(initialTm).length > 0 ? extractData(initialTm) : extractData(initialData));
    const [cmData, setCmData] = useState<any[]>(extractData(initialCm));
    const [cliData, setCliData] = useState<any[]>(extractData(initialCli));
    const [secData, setSecData] = useState<any[]>(extractData(initialSec));
    const [setData, setSetData] = useState<any[]>(extractData(initialSet));

    // Keep state in sync with props
    useEffect(() => {
        setTmData(extractData(initialTm).length > 0 ? extractData(initialTm) : extractData(initialData));
    }, [initialTm, initialData]);

    useEffect(() => {
        setCmData(extractData(initialCm));
    }, [initialCm]);

    useEffect(() => {
        setCliData(extractData(initialCli));
    }, [initialCli]);

    useEffect(() => {
        setSecData(extractData(initialSec));
    }, [initialSec]);

    useEffect(() => {
        setSetData(extractData(initialSet));
    }, [initialSet]);

    // WebSocket Real-time listener matching default views
    useEffect(() => {
        if (window.Echo) {
            window.Echo.private('margins')
                .listen('MarginDataUpdated', (e: any) => {
                    const eventSegment = (e.dashboardData?.segment || e.segment || '').toLowerCase();
                    if (eventSegment && eventSegment !== seg) return;

                    const eventType = (e.dashboardData?.type || e.type || '').toLowerCase();
                    const propsToReload = [];
                    if (eventType === 'tm' || eventType === 'total' || !eventType) propsToReload.push('tmMargins', 'data');
                    if (eventType === 'cm') propsToReload.push('data', 'cmMargins');
                    if (eventType === 'cli') propsToReload.push('cliMargins');
                    if (eventType === 'security') propsToReload.push('securityMargins');
                    if (eventType === 'settlement') propsToReload.push('settlementMargins');

                    router.reload({
                        only: propsToReload.length > 0 ? propsToReload : ['tmMargins', 'cmMargins', 'cliMargins', 'securityMargins', 'settlementMargins', 'data'],
                        preserveScroll: true,
                        preserveState: true,
                        onSuccess: (page: any) => {
                            if (page.props.tmMargins) setTmData(extractData(page.props.tmMargins).length > 0 ? extractData(page.props.tmMargins) : extractData(page.props.data));
                            if (page.props.cmMargins) setCmData(extractData(page.props.cmMargins));
                            if (page.props.cliMargins) setCliData(extractData(page.props.cliMargins));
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
    }, [seg]);

    // Background Auto-Refresh effect: polls every 30s during active browser session
    useEffect(() => {
        let isMounted = true;

        const intervalId = setInterval(async () => {
            if (document.visibilityState === 'visible' && !isRefreshing) {
                try {
                    let refreshType = 'tm';
                    if (seg === 'cm') {
                        refreshType = cmView === 'total' ? 'total' : cmView;
                    } else if (seg === 'slb') {
                        refreshType = cmView === 'total' ? 'tm' : cmView;
                    } else if (seg === 'fo') {
                        refreshType = foView === 'cli_margins' ? 'cli' : 'tm';
                    } else if (seg === 'co') {
                        refreshType = coView === 'cli_margins' ? 'cli' : 'tm';
                    } else if (seg === 'cd') {
                        refreshType = 'tm';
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
                            segment: seg
                        })
                    });

                    if (isMounted) {
                        router.reload({
                            only: ['tmMargins', 'cmMargins', 'cliMargins', 'securityMargins', 'settlementMargins', 'data'],
                            preserveScroll: true,
                            preserveState: true,
                            onSuccess: (page: any) => {
                                if (page.props.tmMargins) setTmData(extractData(page.props.tmMargins).length > 0 ? extractData(page.props.tmMargins) : extractData(page.props.data));
                                if (page.props.cmMargins) setCmData(extractData(page.props.cmMargins));
                                if (page.props.cliMargins) setCliData(extractData(page.props.cliMargins));
                                if (page.props.securityMargins) setSecData(extractData(page.props.securityMargins));
                                if (page.props.settlementMargins) setSetData(extractData(page.props.settlementMargins));
                            }
                        });
                    }
                } catch (err) {
                    console.debug('Background margin poll check (V2):', err);
                }
            }
        }, 30000);

        return () => {
            isMounted = false;
            clearInterval(intervalId);
        };
    }, [seg, cmView, foView, coView, isRefreshing]);

    // Data fetching via async fetch API - avoids Inertia JSON response error
    const handleRefresh = async () => {
        setIsRefreshing(true);
        try {
            let refreshType = 'tm';
            if (seg === 'cm') {
                refreshType = cmView === 'total' ? 'total' : cmView;
            } else if (seg === 'slb') {
                refreshType = cmView === 'total' ? 'tm' : cmView;
            } else if (seg === 'fo') {
                refreshType = foView === 'cli_margins' ? 'cli' : 'tm';
            } else if (seg === 'co') {
                refreshType = coView === 'cli_margins' ? 'cli' : 'tm';
            } else if (seg === 'cd') {
                refreshType = 'tm';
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
                    segment: seg
                })
            });

            // Reload partial props immediately once refresh API completes
            router.reload({
                only: ['tmMargins', 'cmMargins', 'cliMargins', 'securityMargins', 'settlementMargins', 'data'],
                preserveScroll: true,
                preserveState: true,
                onSuccess: (page: any) => {
                    if (page.props.tmMargins) setTmData(extractData(page.props.tmMargins).length > 0 ? extractData(page.props.tmMargins) : extractData(page.props.data));
                    if (page.props.cmMargins) setCmData(extractData(page.props.cmMargins));
                    if (page.props.cliMargins) setCliData(extractData(page.props.cliMargins));
                    if (page.props.securityMargins) setSecData(extractData(page.props.securityMargins));
                    if (page.props.settlementMargins) setSetData(extractData(page.props.settlementMargins));
                },
                onFinish: () => {
                    setIsRefreshing(false);
                }
            });
        } catch (err) {
            console.error('Failed to trigger refresh:', err);
            setIsRefreshing(false);
        }
    };

    // Bulk download trigger via async fetch
    const handleBulkDownload = async () => {
        try {
            let bulkType = 'cli-margins';
            if ((seg === 'cm' || seg === 'slb') && cmView === 'security') bulkType = 'security-margin';
            else if ((seg === 'cm' || seg === 'slb') && cmView === 'settlement') bulkType = 'settlement-margin';

            const res = await fetch('/api/margins/bulk-generate', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || ''
                },
                body: JSON.stringify({
                    type: bulkType,
                    segment: seg
                })
            });
            const result = await res.json();
            alert(result.message || 'Bulk generation job dispatched successfully.');
        } catch (err) {
            console.error('Bulk generate failed:', err);
            alert('Failed to dispatch bulk export.');
        }
    };

    // Member information
    const memberCode = tmData?.[0]?.tm_cp_code || cmData?.[0]?.mem_code || setData?.[0]?.tm_cp_code || '90377';
    const memberName = tmData?.[0]?.tm_cp_name || cmData?.[0]?.mem_name || 'ACME CAPITAL MARKET LTD';
    const asOnDateTime = formatAsOnDateTime(
        tmData?.[0]?.updated_at || cmData?.[0]?.updated_at || setData?.[0]?.updated_at
    );

    // Pagination helper
    const renderPagination = (paginator: any) => {
        if (!paginator || !paginator.links || paginator.links.length <= 3) return null;
        return (
            <div className="flex flex-wrap items-center justify-end gap-1 p-4 border-t border-border/50">
                <div className="text-xs text-muted-foreground mr-4">
                    Showing {paginator.from || 0} to {paginator.to || 0} of {paginator.total || 0} results
                </div>
                {paginator.links.map((link: any, index: number) => {
                    const label = link.label.replace('&laquo;', '«').replace('&raquo;', '»');
                    return (
                        <button
                            key={index}
                            onClick={() => link.url && router.visit(link.url, { preserveScroll: true, preserveState: true })}
                            disabled={!link.url}
                            className={`px-3 py-1.5 text-xs rounded transition-colors ${link.active
                                    ? 'bg-primary text-primary-foreground font-semibold'
                                    : 'bg-muted/50 hover:bg-muted text-muted-foreground'
                                } ${!link.url ? 'opacity-40 cursor-not-allowed' : ''}`}
                            dangerouslySetInnerHTML={{ __html: label }}
                        />
                    );
                })}
            </div>
        );
    };

    // Export Data formatting based on active segment & view mode
    const getExportData = () => {
        if (seg === 'cm' || seg === 'slb') {
            if (cmView === 'total') {
                const headers = seg === 'slb'
                    ? ['TM CODE', 'TM NAME', 'TM CASH (A)', 'TM NON-CASH (B)', 'EFFECTIVE DEPOSIT (C)', 'MARGIN ON FIRST LEG (N)', 'MARGIN ON REVERSE LEG (O)', 'PROP MARGIN (D=N+O)', 'CLI MARGIN > 90% (E)', 'NON-CASH BEN TM (F)', 'TOTAL MARGIN (H=D+E-F)', 'UTILISATION %', 'APPROX. AVAILABLE MARGIN']
                    : ['TM CODE', 'TM NAME', 'TM CASH (A)', 'TM NON-CASH (B)', 'TM/CP EFFECTIVE DEPOSIT (C)', 'TM PROP / CP MARGINS (D)', 'CLI MARGINS > 90% (E)', 'NON-CASH BEN TM (F)', 'NON-CASH BEN CM (G)', 'TOTAL MARGINS (H)', 'UTILISATION %', 'APPROX. AVAILABLE MARGIN'];
                const rows = (tmData || []).map(row => {
                    const propVal = Number(row.prop_margin) || ((Number(row.trade_margin) || 0) + (Number(row.icmtm) || 0) + (Number(row.mtm_loss) || 0));
                    return seg === 'slb' ? [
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
                    ] : [
                        row.tm_cp_code || '',
                        row.tm_cp_name || '',
                        row.cash_collateral ?? 0,
                        row.non_cash_collateral ?? 0,
                        row.effective_deposit ?? 0,
                        propVal,
                        row.cli_margin ?? 0,
                        row.non_cash_ben_tm ?? 0,
                        row.non_cash_ben_cm ?? 0,
                        row.total_margin ?? 0,
                        `${row.utilization ?? 0}%`,
                        (row.effective_deposit || 0) - (row.total_margin || 0)
                    ];
                });
                return { headers, rows };
            } else if (cmView === 'settlement') {
                const headers = seg === 'slb'
                    ? ['TM CODE', 'CLIENT CODE', 'SETTLEMENT NO.', 'BUY MARGIN', 'SELL MARGIN', 'LEND FEE', 'TOTAL MARGINS']
                    : ['TM CODE', 'CLIENT CODE', 'SETTLEMENT NO.', 'UPFRONT MARGIN', 'ICMTM', 'MTM LOSS', 'TOTAL MARGINS'];
                const rows = (setData || []).map(row => seg === 'slb' ? [
                    row.tm_cp_code || '',
                    row.cli_code || '',
                    row.settlement_typ_no || '',
                    row.buy_margin ?? 0,
                    row.sell_margin ?? 0,
                    row.lend_fee ?? 0,
                    row.total_margins ?? 0,
                ] : [
                    row.tm_cp_code || '',
                    row.cli_code || '',
                    row.settlement_typ_no || '',
                    row.upfront_margin ?? 0,
                    row.icmtm ?? 0,
                    row.mtm_loss ?? 0,
                    row.total_margins ?? 0,
                ]);
                return { headers, rows };
            } else {
                const headers = seg === 'slb'
                    ? ['TM CODE', 'CLIENT CODE', 'SETTLEMENT NO.', 'SYMBOL & SERIES', 'BUY QTY', 'BUY MARGIN', 'SELL QTY', 'SELL MARGIN', 'OBLIGATION', 'LEND FEE', 'TOTAL MARGIN']
                    : ['TM CODE', 'CLIENT CODE', 'SETTLEMENT TYPE & NO.', 'SYMBOL & SERIES', 'UPFRONT MARGINS', 'EPI QUANTITY', 'EPI FUNDS'];
                const rows = (secData || []).map(row => seg === 'slb' ? [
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
                ] : [
                    row.tm_cp_code || '',
                    row.cli_code || '',
                    row.settlement_typ_no || '',
                    row.symb_ser || '',
                    row.total_margin ?? 0,
                    row.epi_qty ?? 0,
                    row.epi_funds ?? 0,
                ]);
                return { headers, rows };
            }
        } else if (seg === 'fo') {
            if (foView === 'summary') {
                const headers = ['CASH COLLATERAL', 'NON-CASH COLLATERAL', 'EFFECTIVE DEPOSIT', 'TOTAL MARGIN', 'TM MARGIN >90%', 'CLIENT MARGIN >90%', 'NON-CASH BEN TM', 'NON-CASH BEN CM', 'UTILISATION %'];
                const rows = (tmData || []).map(row => [
                    row.cash_collateral ?? 0,
                    row.non_cash_collateral ?? 0,
                    row.effective_deposit ?? 0,
                    row.total_margin ?? 0,
                    row.tm_cp_margin ?? 0,
                    row.cli_margin ?? 0,
                    row.non_cash_ben_tm ?? 0,
                    row.non_cash_ben_cm ?? 0,
                    `${row.utilization ?? 0}%`
                ]);
                return { headers, rows };
            } else if (foView === 'prop_breakup') {
                const headers = ['TOTAL PROP MARGIN', 'INITIAL MARGIN', 'COBG', 'DELIVERY / ADD. MARGIN', 'EXTREME LOSS MARGIN', 'IUMTM'];
                const rows = (tmData || []).map(row => [
                    row.prop_margin ?? 0,
                    row.ini_margin ?? 0,
                    row.cobg ?? 0,
                    row.delivery_margin ?? 0,
                    row.extrme_loss_margin ?? 0,
                    row.iumtm ?? 0
                ]);
                return { headers, rows };
            } else {
                const headers = ['CLIENT CODE', 'CASH COLLATERAL', 'NON-CASH COLLATERAL', 'TOTAL MARGIN', 'MTM P/L', 'EXCESS MARGINS', 'EXCESS NON-CASH', 'ELIGIBLE NON-CASH'];
                const rows = (cliData || []).map(row => [
                    row.cli_code || '',
                    row.cash_collateral ?? 0,
                    row.non_cash_collateral ?? 0,
                    row.total_margin ?? 0,
                    row.mtm_loss ?? 0,
                    row.cli_excess_margins ?? 0,
                    row.cli_excess_noncash ?? 0,
                    row.eligible_non_cash ?? 0
                ]);
                return { headers, rows };
            }
        } else if (seg === 'cd') {
            const headers = ['TM/CP Code', 'Cash Collat.', 'Non-Cash Collat.', 'Effective Deposit', 'Prop Margin', 'Cli Margin', 'Total Margin', 'Utilization %', 'TM Margin', 'IUMTM', 'Ini Margin', 'COBG', 'Delivery Margin', 'Extr. Loss Margin'];
            const rows = (tmData || []).map(row => [
                row.tm_cp_code || '',
                row.cash_collateral ?? 0,
                row.non_cash_collateral ?? 0,
                row.effective_deposit ?? 0,
                row.prop_margin ?? 0,
                row.cli_margin ?? 0,
                row.total_margin ?? 0,
                `${row.utilization ?? 0}%`,
                row.tm_cp_margin ?? 0,
                row.iumtm ?? 0,
                row.ini_margin ?? 0,
                row.cobg ?? 0,
                row.delivery_margin ?? 0,
                row.extrme_loss_margin ?? 0,
            ]);
            return { headers, rows };
        } else {
            // CO Segment
            if (coView === 'summary') {
                const headers = ['CASH COLLATERAL', 'NON-CASH COLLATERAL', 'EFFECTIVE DEPOSIT', 'TOTAL MARGIN', 'TM MARGIN >90%', 'CLIENT MARGIN >90%', 'NON-CASH BEN TM', 'NON-CASH BEN CM', 'UTILISATION %'];
                const rows = (tmData || []).map(row => [
                    row.cash_collateral ?? 0,
                    row.non_cash_collateral ?? 0,
                    row.effective_deposit ?? 0,
                    row.total_margin ?? 0,
                    row.tm_cp_margin ?? 0,
                    row.cli_margin ?? 0,
                    row.non_cash_ben_tm ?? 0,
                    row.non_cash_ben_cm ?? 0,
                    `${row.utilization ?? 0}%`
                ]);
                return { headers, rows };
            } else if (coView === 'prop_breakup') {
                const headers = ['TOTAL PROP MARGIN', 'INITIAL MARGIN', 'COBG', 'DELIVERY / ADD. MARGIN', 'EXTREME LOSS MARGIN', 'IUMTM'];
                const rows = (tmData || []).map(row => [
                    row.prop_margin ?? 0,
                    row.ini_margin ?? 0,
                    row.cobg ?? 0,
                    row.delivery_margin ?? 0,
                    row.extrme_loss_margin ?? 0,
                    row.iumtm ?? 0
                ]);
                return { headers, rows };
            } else {
                const headers = ['CLIENT CODE', 'CASH COLLATERAL', 'NON-CASH COLLATERAL', 'TOTAL MARGIN', 'MTM P/L', 'EXCESS MARGINS', 'EXCESS NON-CASH', 'ELIGIBLE NON-CASH'];
                const rows = (cliData || []).map(row => [
                    row.cli_code || '',
                    row.cash_collateral ?? 0,
                    row.non_cash_collateral ?? 0,
                    row.total_margin ?? 0,
                    row.mtm_loss ?? 0,
                    row.cli_excess_margins ?? 0,
                    row.cli_excess_noncash ?? 0,
                    row.eligible_non_cash ?? 0
                ]);
                return { headers, rows };
            }
        }
    };

    return (
        <V2Layout>
            <Head title={`${segment.toUpperCase()} Margins (V2)`} />

            <div className="flex flex-col gap-6">

                {/* 1. Header & Actions Bar */}
                <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-bold">
                            <User className="h-6 w-6" />
                        </div>
                        <div>
                            <div className="flex items-center gap-3">
                                <h1 className="text-2xl font-bold tracking-tight">
                                    {memberName} ({memberCode})
                                </h1>
                                <Badge variant="outline" className="text-xs px-2.5 py-0.5 uppercase bg-primary/10 text-primary border-primary/30">
                                    {segment.toUpperCase()}
                                </Badge>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 shadow-2xs">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Live Sync Active
                                </span>
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                As-on: {asOnDateTime} &bull; Real-time Margin Risk System
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <ExportButtons
                            getData={getExportData}
                            title={`${segment.toUpperCase()}_MARGINS`}
                            segment={segment}
                            memberCode={memberCode}
                        />
                        <Button
                            variant="outline"
                            onClick={handleRefresh}
                            disabled={isRefreshing}
                            className="bg-background/50 backdrop-blur-sm shadow-xs"
                        >
                            <RefreshCcw className={`w-4 h-4 mr-2 ${isRefreshing ? 'animate-spin text-primary' : ''}`} />
                            {isRefreshing ? 'Syncing...' : 'Live Sync'}
                        </Button>
                        <Button onClick={handleBulkDownload} className="shadow-xs">
                            <DownloadCloud className="w-4 h-4 mr-2" />
                            Bulk Export
                        </Button>
                    </div>
                </div>

                {/* Error Banner */}
                {error && (
                    <div className="bg-destructive/10 border border-destructive/20 text-destructive px-4 py-3 rounded-lg flex items-center gap-3">
                        <AlertTriangle className="w-5 h-5 shrink-0" />
                        <p className="text-sm font-medium">{error}</p>
                    </div>
                )}

                {/* 2. Sub-View Mode Selectors for CM and FO */}
                {/* 2. Sub-View Mode Selectors for CM, SLB and FO */}
                {(seg === 'cm' || seg === 'slb') && (
                    <div className="flex gap-2 border-b border-border/50 pb-2">
                        <Button
                            variant={cmView === 'total' ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => setCmView('total')}
                            className="text-xs font-semibold"
                        >
                            Total Margins
                        </Button>
                        <Button
                            variant={cmView === 'settlement' ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => setCmView('settlement')}
                            className="text-xs font-semibold"
                        >
                            Settlement Level Margins
                        </Button>
                        <Button
                            variant={cmView === 'security' ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => setCmView('security')}
                            className="text-xs font-semibold"
                        >
                            Security Margins
                        </Button>
                    </div>
                )}

                {seg === 'fo' && (
                    <div className="flex gap-2 border-b border-border/50 pb-2">
                        <Button
                            variant={foView === 'summary' ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => setFoView('summary')}
                            className="text-xs font-semibold"
                        >
                            Margin Summary
                        </Button>
                        <Button
                            variant={foView === 'prop_breakup' ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => setFoView('prop_breakup')}
                            className="text-xs font-semibold"
                        >
                            Proprietary Margin Breakup
                        </Button>
                        <Button
                            variant={foView === 'cli_margins' ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => setFoView('cli_margins')}
                            className="text-xs font-semibold"
                        >
                            Client Margins
                        </Button>
                    </div>
                )}

                {seg === 'co' && (
                    <div className="flex gap-2 border-b border-border/50 pb-2">
                        <Button
                            variant={coView === 'summary' ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => setCoView('summary')}
                            className="text-xs font-semibold"
                        >
                            Margin Summary
                        </Button>
                        <Button
                            variant={coView === 'prop_breakup' ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => setCoView('prop_breakup')}
                            className="text-xs font-semibold"
                        >
                            Proprietary Margin Breakup
                        </Button>
                        <Button
                            variant={coView === 'cli_margins' ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => setCoView('cli_margins')}
                            className="text-xs font-semibold"
                        >
                            Client Margins
                        </Button>
                    </div>
                )}

                {/* 3. Main Data Card */}
                <Card className="bg-background/60 backdrop-blur-sm border-border/50 shadow-sm overflow-hidden">
                    <CardHeader className="bg-muted/30 border-b border-border/50 py-3.5 px-6">
                        <div className="flex justify-between items-center">
                            <div className="flex items-center gap-2.5">
                                <Layers className="w-4 h-4 text-primary" />
                                <CardTitle className="text-base uppercase tracking-wide">
                                    {(seg === 'cm' || seg === 'slb') && (cmView === 'total' ? `${seg.toUpperCase()} Margin Summary` : cmView === 'settlement' ? `${seg.toUpperCase()} Settlement-Level Margins` : `${seg.toUpperCase()} Security Margins`)}
                                    {seg === 'fo' && (foView === 'summary' ? 'FO Margin Summary' : foView === 'prop_breakup' ? 'Proprietary Margin Breakup' : 'Client Margins')}
                                    {seg === 'cd' && 'CD Margin Summary'}
                                    {seg === 'co' && (coView === 'summary' ? 'CO Margin Summary' : coView === 'prop_breakup' ? 'Proprietary Margin Breakup' : 'Client Margins')}
                                </CardTitle>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">

                        {/* CM & SLB SEGMENT TABLES */}
                        {(seg === 'cm' || seg === 'slb') && (
                            <>
                                {cmView === 'total' && (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-slate-100/90 dark:bg-muted/80 text-slate-700 dark:text-slate-200 uppercase tracking-wider font-bold border-b border-slate-300 dark:border-border text-[11px]">
                                                <tr>
                                                    <th className="px-4 py-3.5">TM Code</th>
                                                    <th className="px-4 py-3.5">TM Name</th>
                                                    <th className="px-4 py-3.5 text-right">TM Cash (A)</th>
                                                    <th className="px-4 py-3.5 text-right">TM Non-Cash (B)</th>
                                                    <th className="px-4 py-3.5 text-right">Effective Deposit (C)</th>
                                                    {seg === 'slb' && (
                                                        <>
                                                            <th className="px-4 py-3.5 text-right">First Leg Margin (N)</th>
                                                            <th className="px-4 py-3.5 text-right">Reverse Leg Margin (O)</th>
                                                        </>
                                                    )}
                                                    <th className="px-4 py-3.5 text-right">{seg === 'slb' ? 'Prop Margin (D=N+O)' : 'Prop Margin (D)'}</th>
                                                    <th className="px-4 py-3.5 text-right">Cli Margins (E)</th>
                                                    <th className="px-4 py-3.5 text-right">Non-Cash Ben TM (F)</th>
                                                    {seg !== 'slb' && <th className="px-4 py-3.5 text-right">Non-Cash Ben CM (G)</th>}
                                                    <th className="px-4 py-3.5 text-right">{seg === 'slb' ? 'Total Margins (H=D+E-F)' : 'Total Margins (H)'}</th>
                                                    <th className="px-4 py-3.5 text-right">Utilization %</th>
                                                    <th className="px-4 py-3.5 text-right">Approx Available</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-200 dark:divide-border/60 bg-white dark:bg-transparent">
                                                {tmData && tmData.length > 0 ? tmData.map((row, i) => {
                                                    const approxAvailable = (row.effective_deposit || 0) - (row.total_margin || 0);
                                                    const propVal = Number(row.prop_margin) || ((Number(row.trade_margin) || 0) + (Number(row.icmtm) || 0) + (Number(row.mtm_loss) || 0));
                                                    const hasBreakdown = (Number(row.trade_margin) || 0) > 0 || (Number(row.icmtm) || 0) > 0;
                                                    return (
                                                        <tr key={i} className="hover:bg-slate-50/80 dark:hover:bg-muted/30 transition-colors">
                                                            <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{row.tm_cp_code}</td>
                                                            <td className="px-4 py-3 text-slate-600 dark:text-muted-foreground">{row.tm_cp_name || '-'}</td>
                                                            <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cash_collateral)?.toLocaleString()}</td>
                                                            <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.non_cash_collateral)?.toLocaleString()}</td>
                                                            <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900 dark:text-white">₹{Number(row.effective_deposit)?.toLocaleString()}</td>
                                                            {seg === 'slb' && (
                                                                <>
                                                                    <td className="px-4 py-3 text-right tabular-nums text-primary font-semibold">₹{Number(row.first_leg_margin)?.toLocaleString()}</td>
                                                                    <td className="px-4 py-3 text-right tabular-nums text-primary font-semibold">₹{Number(row.reverse_leg_margin)?.toLocaleString()}</td>
                                                                </>
                                                            )}
                                                            <td className="px-4 py-3 text-right tabular-nums">
                                                                <div className="font-semibold text-slate-900 dark:text-slate-100">₹{Number(propVal)?.toLocaleString()}</div>
                                                                {hasBreakdown && (
                                                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-normal mt-0.5 whitespace-nowrap">
                                                                        (Trade: ₹{Number(row.trade_margin)?.toLocaleString()} | ICMTM: ₹{Number(row.icmtm)?.toLocaleString()})
                                                                    </div>
                                                                )}
                                                            </td>
                                                            <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cli_margin)?.toLocaleString()}</td>
                                                            <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.non_cash_ben_tm)?.toLocaleString()}</td>
                                                            {seg !== 'slb' && <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.non_cash_ben_cm)?.toLocaleString()}</td>}
                                                            <td className="px-4 py-3 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400 text-[13px]">₹{Number(row.total_margin)?.toLocaleString()}</td>
                                                            <td className="px-4 py-3 text-right tabular-nums font-bold">
                                                                <Badge variant={Number(row.utilization) > 80 ? 'destructive' : 'secondary'} className="tabular-nums font-semibold text-xs px-2 py-0.5">
                                                                    {row.utilization}%
                                                                </Badge>
                                                            </td>
                                                            <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                                                                <span className="inline-block px-2.5 py-1 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/50">
                                                                    ₹{Number(approxAvailable)?.toLocaleString()}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    );
                                                }) : (
                                                    <tr>
                                                        <td colSpan={seg === 'slb' ? 13 : 12} className="text-center py-12 text-muted-foreground">No TM margin data available</td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                        {renderPagination(initialTm)}
                                    </div>
                                )}

                                {cmView === 'settlement' && (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-slate-100/90 dark:bg-muted/80 text-slate-700 dark:text-slate-200 uppercase tracking-wider font-bold border-b border-slate-300 dark:border-border text-[11px]">
                                                <tr>
                                                    <th className="px-4 py-3.5">TM Code</th>
                                                    <th className="px-4 py-3.5">Client Code</th>
                                                    <th className="px-4 py-3.5">Settlement No.</th>
                                                    {seg === 'slb' ? (
                                                        <>
                                                            <th className="px-4 py-3.5 text-right">Buy Margin</th>
                                                            <th className="px-4 py-3.5 text-right">Sell Margin</th>
                                                            <th className="px-4 py-3.5 text-right">Lend Fee</th>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <th className="px-4 py-3.5 text-right">Upfront Margin</th>
                                                            <th className="px-4 py-3.5 text-right">ICMTM</th>
                                                            <th className="px-4 py-3.5 text-right">MTM Loss</th>
                                                        </>
                                                    )}
                                                    <th className="px-4 py-3.5 text-right">Total Margins</th>
                                                    <th className="px-4 py-3.5 text-center">Action</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-200 dark:divide-border/60 bg-white dark:bg-transparent">
                                                {setData && setData.length > 0 ? setData.map((row, i) => (
                                                    <tr
                                                        key={i}
                                                        onClick={() => handleOpenSettlementModal(row)}
                                                        className="hover:bg-slate-50/80 dark:hover:bg-muted/30 transition-colors cursor-pointer group"
                                                        title="Click to view underlying securities details"
                                                    >
                                                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{row.tm_cp_code}</td>
                                                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300 font-bold">{row.cli_code}</td>
                                                        <td className="px-4 py-3 text-slate-600 dark:text-muted-foreground">{row.settlement_typ_no}</td>
                                                        {seg === 'slb' ? (
                                                            <>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.buy_margin)?.toLocaleString()}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.sell_margin)?.toLocaleString()}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.lend_fee)?.toLocaleString()}</td>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.upfront_margin)?.toLocaleString()}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.icmtm)?.toLocaleString()}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums font-semibold text-rose-600 dark:text-rose-400">₹{Number(row.mtm_loss)?.toLocaleString()}</td>
                                                            </>
                                                        )}
                                                        <td className="px-4 py-3 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400 text-[13px]">₹{Number(row.total_margins)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-center" onClick={(e) => { e.stopPropagation(); handleOpenSettlementModal(row); }}>
                                                            <button
                                                                type="button"
                                                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-primary hover:text-primary-foreground bg-primary/10 hover:bg-primary rounded transition-colors"
                                                            >
                                                                <Eye className="w-3.5 h-3.5" /> Details
                                                            </button>
                                                        </td>
                                                    </tr>
                                                )) : (
                                                    <tr>
                                                        <td colSpan={8} className="text-center py-12 text-muted-foreground">No settlement margin data available</td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                        {renderPagination(initialSet)}
                                    </div>
                                )}

                                {cmView === 'security' && (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-slate-100/90 dark:bg-muted/80 text-slate-700 dark:text-slate-200 uppercase tracking-wider font-bold border-b border-slate-300 dark:border-border text-[11px]">
                                                {seg === 'slb' ? (
                                                    <tr>
                                                        <th className="px-4 py-3.5">TM Code</th>
                                                        <th className="px-4 py-3.5">Client Code</th>
                                                        <th className="px-4 py-3.5">Settlement No.</th>
                                                        <th className="px-4 py-3.5">Symbol & Series</th>
                                                        <th className="px-4 py-3.5 text-right">Buy Qty</th>
                                                        <th className="px-4 py-3.5 text-right">Buy Margin</th>
                                                        <th className="px-4 py-3.5 text-right">Sell Qty</th>
                                                        <th className="px-4 py-3.5 text-right">Sell Margin</th>
                                                        <th className="px-4 py-3.5 text-right">Obligation</th>
                                                        <th className="px-4 py-3.5 text-right">Lend Fee</th>
                                                        <th className="px-4 py-3.5 text-right">Total Margin</th>
                                                        <th className="px-4 py-3.5 text-center">Action</th>
                                                    </tr>
                                                ) : (
                                                    <tr>
                                                        <th className="px-4 py-3.5">TM Code</th>
                                                        <th className="px-4 py-3.5">Client Code</th>
                                                        <th className="px-4 py-3.5">Settlement Type & No.</th>
                                                        <th className="px-4 py-3.5">Symbol & Series</th>
                                                        <th className="px-4 py-3.5 text-right">Upfront Margins</th>
                                                        <th className="px-4 py-3.5 text-right">EPI Quantity</th>
                                                        <th className="px-4 py-3.5 text-right">EPI Funds</th>
                                                        <th className="px-4 py-3.5 text-center">Action</th>
                                                    </tr>
                                                )}
                                            </thead>
                                            <tbody className="divide-y divide-slate-200 dark:divide-border/60 bg-white dark:bg-transparent">
                                                {secData && secData.length > 0 ? secData.map((row, i) => (
                                                    <tr
                                                        key={i}
                                                        onClick={() => handleOpenSecurityModal(row)}
                                                        className="hover:bg-slate-50/80 dark:hover:bg-muted/30 transition-colors cursor-pointer group"
                                                        title="Click to view complete security & trade details"
                                                    >
                                                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{row.tm_cp_code}</td>
                                                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300 font-medium">{row.cli_code || '-'}</td>
                                                        {seg === 'slb' ? (
                                                            <>
                                                                <td className="px-4 py-3 text-slate-600 dark:text-muted-foreground">{row.settlement_typ_no}</td>
                                                                <td className="px-4 py-3 font-bold text-indigo-700 dark:text-indigo-400">{row.symb_ser}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">{Number(row.buy_qty)?.toLocaleString()}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.buy_margin)?.toLocaleString()}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">{Number(row.sell_qty)?.toLocaleString()}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.sell_margin)?.toLocaleString()}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.obligation)?.toLocaleString()}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.lend_fee)?.toLocaleString()}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400 text-[13px]">₹{Number(row.total_margin)?.toLocaleString()}</td>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <td className="px-4 py-3 text-slate-600 dark:text-muted-foreground">{row.settlement_typ_no}</td>
                                                                <td className="px-4 py-3 font-bold text-slate-800 dark:text-slate-100">{row.symb_ser}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400 text-[13px]">₹{Number(row.total_margin)?.toLocaleString()}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums font-medium text-slate-700 dark:text-slate-300">{Number(row.epi_qty || 0)?.toLocaleString()}</td>
                                                                <td className="px-4 py-3 text-right tabular-nums font-medium text-slate-700 dark:text-slate-300">₹{Number(row.epi_funds || 0)?.toLocaleString()}</td>
                                                            </>
                                                        )}
                                                        <td className="px-4 py-3 text-center" onClick={(e) => { e.stopPropagation(); handleOpenSecurityModal(row); }}>
                                                            <button
                                                                type="button"
                                                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-white bg-emerald-500/10 hover:bg-emerald-600 rounded transition-colors"
                                                            >
                                                                <Eye className="w-3.5 h-3.5" /> Details
                                                            </button>
                                                        </td>
                                                    </tr>
                                                )) : (
                                                    <tr>
                                                        <td colSpan={seg === 'slb' ? 12 : 8} className="text-center py-12 text-muted-foreground">No security margin data available</td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                        {renderPagination(initialSec)}
                                    </div>
                                )}
                            </>
                        )}

                        {/* FO SEGMENT TABLES */}
                        {seg === 'fo' && (
                            <>
                                {foView === 'summary' && (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-slate-100/90 dark:bg-muted/80 text-slate-700 dark:text-slate-200 uppercase tracking-wider font-bold border-b border-slate-300 dark:border-border text-[11px]">
                                                <tr>
                                                    <th className="px-4 py-3.5 text-right">Cash Collat.</th>
                                                    <th className="px-4 py-3.5 text-right">Non-Cash Collat.</th>
                                                    <th className="px-4 py-3.5 text-right">Effective Deposit</th>
                                                    <th className="px-4 py-3.5 text-right">Total Margin</th>
                                                    <th className="px-4 py-3.5 text-right">TM Margin &gt;90%</th>
                                                    <th className="px-4 py-3.5 text-right">Client Margin &gt;90%</th>
                                                    <th className="px-4 py-3.5 text-right">Non-Cash Ben TM</th>
                                                    <th className="px-4 py-3.5 text-right">Non-Cash Ben CM</th>
                                                    <th className="px-4 py-3.5 text-right">Utilization %</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-200 dark:divide-border/60 bg-white dark:bg-transparent">
                                                {tmData && tmData.length > 0 ? tmData.map((row, i) => (
                                                    <tr key={i} className="hover:bg-slate-50/80 dark:hover:bg-muted/30 transition-colors">
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cash_collateral)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.non_cash_collateral)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900 dark:text-white">₹{Number(row.effective_deposit)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400 text-[13px]">₹{Number(row.total_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.tm_cp_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cli_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.non_cash_ben_tm)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.non_cash_ben_cm)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums font-bold">
                                                            <Badge variant={Number(row.utilization) > 80 ? 'destructive' : 'secondary'} className="tabular-nums font-semibold text-xs px-2 py-0.5">{row.utilization}%</Badge>
                                                        </td>
                                                    </tr>
                                                )) : (
                                                    <tr>
                                                        <td colSpan={9} className="text-center py-12 text-muted-foreground">No FO margin data available</td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                        {renderPagination(initialTm)}
                                    </div>
                                )}

                                {foView === 'prop_breakup' && (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-slate-100/90 dark:bg-muted/80 text-slate-700 dark:text-slate-200 uppercase tracking-wider font-bold border-b border-slate-300 dark:border-border text-[11px]">
                                                <tr>
                                                    <th className="px-4 py-3.5 text-right">Total Prop Margin</th>
                                                    <th className="px-4 py-3.5 text-right">Initial Margin</th>
                                                    <th className="px-4 py-3.5 text-right">COBG</th>
                                                    <th className="px-4 py-3.5 text-right">Delivery / Add. Margin</th>
                                                    <th className="px-4 py-3.5 text-right">Extreme Loss Margin</th>
                                                    <th className="px-4 py-3.5 text-right">IUMTM</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-200 dark:divide-border/60 bg-white dark:bg-transparent">
                                                {tmData && tmData.length > 0 ? tmData.map((row, i) => (
                                                    <tr key={i} className="hover:bg-slate-50/80 dark:hover:bg-muted/30 transition-colors">
                                                        <td className="px-4 py-3 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400 text-[13px]">₹{Number(row.prop_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.ini_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cobg)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.delivery_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.extrme_loss_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-rose-600 dark:text-rose-400">₹{Number(row.iumtm)?.toLocaleString()}</td>
                                                    </tr>
                                                )) : (
                                                    <tr>
                                                        <td colSpan={6} className="text-center py-12 text-muted-foreground">No proprietary margin breakup data available</td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                        {renderPagination(initialTm)}
                                    </div>
                                )}

                                {foView === 'cli_margins' && (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-slate-100/90 dark:bg-muted/80 text-slate-700 dark:text-slate-200 uppercase tracking-wider font-bold border-b border-slate-300 dark:border-border text-[11px]">
                                                <tr>
                                                    <th className="px-4 py-3.5">Client Code</th>
                                                    <th className="px-4 py-3.5 text-right">Cash Collat.</th>
                                                    <th className="px-4 py-3.5 text-right">Non-Cash Collat.</th>
                                                    <th className="px-4 py-3.5 text-right">Total Margin</th>
                                                    <th className="px-4 py-3.5 text-right">MTM P/L</th>
                                                    <th className="px-4 py-3.5 text-right">Excess Margins</th>
                                                    <th className="px-4 py-3.5 text-right">Excess Non-Cash</th>
                                                    <th className="px-4 py-3.5 text-right">Eligible Non-Cash</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-200 dark:divide-border/60 bg-white dark:bg-transparent">
                                                {cliData && cliData.length > 0 ? cliData.map((row, i) => (
                                                    <tr key={i} className="hover:bg-slate-50/80 dark:hover:bg-muted/30 transition-colors">
                                                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{row.cli_code}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cash_collateral)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.non_cash_collateral)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400 text-[13px]">₹{Number(row.total_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-rose-600 dark:text-rose-400">₹{Number(row.mtm_loss)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cli_excess_margins)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cli_excess_noncash)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.eligible_non_cash)?.toLocaleString()}</td>
                                                    </tr>
                                                )) : (
                                                    <tr>
                                                        <td colSpan={8} className="text-center py-12 text-muted-foreground">No client margin data available</td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                        {renderPagination(initialCli)}
                                    </div>
                                )}
                            </>
                        )}

                        {/* CD SEGMENT TABLE */}
                        {seg === 'cd' && (
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-slate-100/90 dark:bg-muted/80 text-slate-700 dark:text-slate-200 uppercase tracking-wider font-bold border-b border-slate-300 dark:border-border text-[11px]">
                                        <tr>
                                            <th className="px-3.5 py-3.5">TM/CP Code</th>
                                            <th className="px-3.5 py-3.5 text-right">Cash Collat.</th>
                                            <th className="px-3.5 py-3.5 text-right">Non-Cash Collat.</th>
                                            <th className="px-3.5 py-3.5 text-right">Effective Deposit</th>
                                            <th className="px-3.5 py-3.5 text-right">Prop Margin</th>
                                            <th className="px-3.5 py-3.5 text-right">Cli Margin</th>
                                            <th className="px-3.5 py-3.5 text-right">Total Margin</th>
                                            <th className="px-3.5 py-3.5 text-right">Utilization %</th>
                                            <th className="px-3.5 py-3.5 text-right">TM Margin</th>
                                            <th className="px-3.5 py-3.5 text-right">IUMTM</th>
                                            <th className="px-3.5 py-3.5 text-right">Ini Margin</th>
                                            <th className="px-3.5 py-3.5 text-right">COBG</th>
                                            <th className="px-3.5 py-3.5 text-right">Delivery Margin</th>
                                            <th className="px-3.5 py-3.5 text-right">Extr. Loss Margin</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200 dark:divide-border/60 bg-white dark:bg-transparent">
                                        {tmData && tmData.length > 0 ? tmData.map((row, i) => (
                                            <tr key={i} className="hover:bg-slate-50/80 dark:hover:bg-muted/30 transition-colors">
                                                <td className="px-3.5 py-3 font-semibold text-slate-900 dark:text-slate-100">{row.tm_cp_code}</td>
                                                <td className="px-3.5 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cash_collateral)?.toLocaleString()}</td>
                                                <td className="px-3.5 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.non_cash_collateral)?.toLocaleString()}</td>
                                                <td className="px-3.5 py-3 text-right tabular-nums font-semibold text-slate-900 dark:text-white">₹{Number(row.effective_deposit)?.toLocaleString()}</td>
                                                <td className="px-3.5 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.prop_margin)?.toLocaleString()}</td>
                                                <td className="px-3.5 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cli_margin)?.toLocaleString()}</td>
                                                <td className="px-3.5 py-3 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400 text-[13px]">₹{Number(row.total_margin)?.toLocaleString()}</td>
                                                <td className="px-3.5 py-3 text-right tabular-nums font-bold">
                                                    <Badge variant={Number(row.utilization) > 80 ? 'destructive' : 'secondary'} className="tabular-nums font-semibold text-xs px-2 py-0.5">{row.utilization}%</Badge>
                                                </td>
                                                <td className="px-3.5 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.tm_cp_margin)?.toLocaleString()}</td>
                                                <td className="px-3.5 py-3 text-right tabular-nums font-semibold text-rose-600 dark:text-rose-400">₹{Number(row.iumtm)?.toLocaleString()}</td>
                                                <td className="px-3.5 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.ini_margin)?.toLocaleString()}</td>
                                                <td className="px-3.5 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cobg)?.toLocaleString()}</td>
                                                <td className="px-3.5 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.delivery_margin)?.toLocaleString()}</td>
                                                <td className="px-3.5 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.extrme_loss_margin)?.toLocaleString()}</td>
                                            </tr>
                                        )) : (
                                            <tr>
                                                <td colSpan={14} className="text-center py-12 text-muted-foreground">No CD margin data available</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                                {renderPagination(initialTm)}
                            </div>
                        )}

                        {/* CO SEGMENT TABLES */}
                        {seg === 'co' && (
                            <>
                                {coView === 'summary' && (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-slate-100/90 dark:bg-muted/80 text-slate-700 dark:text-slate-200 uppercase tracking-wider font-bold border-b border-slate-300 dark:border-border text-[11px]">
                                                <tr>
                                                    <th className="px-4 py-3.5 text-right">Cash Collat.</th>
                                                    <th className="px-4 py-3.5 text-right">Non-Cash Collat.</th>
                                                    <th className="px-4 py-3.5 text-right">Effective Deposit</th>
                                                    <th className="px-4 py-3.5 text-right">Total Margin</th>
                                                    <th className="px-4 py-3.5 text-right">TM Margin &gt;90%</th>
                                                    <th className="px-4 py-3.5 text-right">Client Margin &gt;90%</th>
                                                    <th className="px-4 py-3.5 text-right">Non-Cash Ben TM</th>
                                                    <th className="px-4 py-3.5 text-right">Non-Cash Ben CM</th>
                                                    <th className="px-4 py-3.5 text-right">Utilization %</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-200 dark:divide-border/60 bg-white dark:bg-transparent">
                                                {tmData && tmData.length > 0 ? tmData.map((row, i) => (
                                                    <tr key={i} className="hover:bg-slate-50/80 dark:hover:bg-muted/30 transition-colors">
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cash_collateral)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.non_cash_collateral)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900 dark:text-white">₹{Number(row.effective_deposit)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400 text-[13px]">₹{Number(row.total_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.tm_cp_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cli_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.non_cash_ben_tm)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.non_cash_ben_cm)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums font-bold">
                                                            <Badge variant={Number(row.utilization) > 80 ? 'destructive' : 'secondary'} className="tabular-nums font-semibold text-xs px-2 py-0.5">{row.utilization}%</Badge>
                                                        </td>
                                                    </tr>
                                                )) : (
                                                    <tr>
                                                        <td colSpan={9} className="text-center py-12 text-muted-foreground">No CO margin data available</td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                        {renderPagination(initialTm)}
                                    </div>
                                )}

                                {coView === 'prop_breakup' && (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-slate-100/90 dark:bg-muted/80 text-slate-700 dark:text-slate-200 uppercase tracking-wider font-bold border-b border-slate-300 dark:border-border text-[11px]">
                                                <tr>
                                                    <th className="px-4 py-3.5 text-right">Total Prop Margin</th>
                                                    <th className="px-4 py-3.5 text-right">Initial Margin</th>
                                                    <th className="px-4 py-3.5 text-right">COBG</th>
                                                    <th className="px-4 py-3.5 text-right">Delivery / Add. Margin</th>
                                                    <th className="px-4 py-3.5 text-right">Extreme Loss Margin</th>
                                                    <th className="px-4 py-3.5 text-right">IUMTM</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-200 dark:divide-border/60 bg-white dark:bg-transparent">
                                                {tmData && tmData.length > 0 ? tmData.map((row, i) => (
                                                    <tr key={i} className="hover:bg-slate-50/80 dark:hover:bg-muted/30 transition-colors">
                                                        <td className="px-4 py-3 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400 text-[13px]">₹{Number(row.prop_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.ini_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cobg)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.delivery_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.extrme_loss_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-rose-600 dark:text-rose-400">₹{Number(row.iumtm)?.toLocaleString()}</td>
                                                    </tr>
                                                )) : (
                                                    <tr>
                                                        <td colSpan={6} className="text-center py-12 text-muted-foreground">No proprietary margin breakup data available</td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                        {renderPagination(initialTm)}
                                    </div>
                                )}

                                {coView === 'cli_margins' && (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-slate-100/90 dark:bg-muted/80 text-slate-700 dark:text-slate-200 uppercase tracking-wider font-bold border-b border-slate-300 dark:border-border text-[11px]">
                                                <tr>
                                                    <th className="px-4 py-3.5">Client Code</th>
                                                    <th className="px-4 py-3.5 text-right">Cash Collat.</th>
                                                    <th className="px-4 py-3.5 text-right">Non-Cash Collat.</th>
                                                    <th className="px-4 py-3.5 text-right">Total Margin</th>
                                                    <th className="px-4 py-3.5 text-right">MTM P/L</th>
                                                    <th className="px-4 py-3.5 text-right">Excess Margins</th>
                                                    <th className="px-4 py-3.5 text-right">Excess Non-Cash</th>
                                                    <th className="px-4 py-3.5 text-right">Eligible Non-Cash</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-200 dark:divide-border/60 bg-white dark:bg-transparent">
                                                {cliData && cliData.length > 0 ? cliData.map((row, i) => (
                                                    <tr key={i} className="hover:bg-slate-50/80 dark:hover:bg-muted/30 transition-colors">
                                                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{row.cli_code}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cash_collateral)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.non_cash_collateral)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400 text-[13px]">₹{Number(row.total_margin)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-rose-600 dark:text-rose-400">₹{Number(row.mtm_loss)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cli_excess_margins)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.cli_excess_noncash)?.toLocaleString()}</td>
                                                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium">₹{Number(row.eligible_non_cash)?.toLocaleString()}</td>
                                                    </tr>
                                                )) : (
                                                    <tr>
                                                        <td colSpan={8} className="text-center py-12 text-muted-foreground">No client margin data available</td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                        {renderPagination(initialCli)}
                                    </div>
                                )}
                            </>
                        )}

                    </CardContent>
                </Card>

            </div>

            {/* Modal for Settlement Details */}
            <SettlementDetailModal
                isOpen={isSettlementModalOpen}
                onClose={handleCloseSettlementModal}
                settlement={selectedSettlement}
                segment={seg}
                isModern={true}
            />

            {/* Modal for Security Details */}
            <SecurityDetailModal
                isOpen={isSecurityModalOpen}
                onClose={handleCloseSecurityModal}
                security={selectedSecurity}
                segment={seg}
                isModern={true}
            />
        </V2Layout>
    );
}
