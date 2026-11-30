import { useState, useEffect } from 'react';
import { usePage } from '@inertiajs/react';
import { X, Search, FileDown, Layers, AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Badge } from '@/Components/ui/badge';
import { formatClientError } from '@/lib/utils';
import { PageProps } from '@/types';

export interface SettlementRowData {
    id?: number | string;
    tm_cp_code?: string;
    cli_code?: string;
    settlement_typ_no?: string;
    upfront_margin?: number | string;
    icmtm?: number | string;
    mtm_loss?: number | string;
    buy_margin?: number | string;
    sell_margin?: number | string;
    lend_fee?: number | string;
    total_margins?: number | string;
    segment?: string;
    margin_date?: string;
    [key: string]: any;
}

export interface SecurityRowData {
    id?: number | string;
    tm_cp_code?: string;
    settlement_typ_no?: string;
    cli_code?: string;
    symb_ser?: string;
    total_margin?: number | string;
    net_qty?: number | string;
    net_val?: number | string;
    buy_qty?: number | string;
    buy_margin?: number | string;
    buy_value?: number | string;
    sell_qty?: number | string;
    sell_value?: number | string;
    sell_margin?: number | string;
    obligation?: number | string;
    lend_fee?: number | string;
    icmtm?: number | string;
    epi_qty?: number | string;
    epi_funds?: number | string;
    eod_mtm?: number | string;
    segment?: string;
    margin_date?: string;
    [key: string]: any;
}

interface SettlementDetailModalProps {
    isOpen: boolean;
    onClose: () => void;
    settlement: SettlementRowData | null;
    segment?: string;
    isModern?: boolean; // True for V2 & V3 layouts
}

export default function SettlementDetailModal({
    isOpen,
    onClose,
    settlement,
    segment: propSegment,
    isModern = false,
}: SettlementDetailModalProps) {
    const { appDebug } = usePage<PageProps>().props;
    const [securities, setSecurities] = useState<SecurityRowData[]>([]);
    const [loading, setLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [searchFilter, setSearchFilter] = useState<string>('');

    const effectiveSegment = (settlement?.segment || propSegment || 'CM').toLowerCase();
    const isSlb = effectiveSegment === 'slb';

    // Fetch underlying securities whenever modal is opened with a settlement
    useEffect(() => {
        if (!isOpen || !settlement) {
            setSecurities([]);
            setError(null);
            setSearchFilter('');
            return;
        }

        const fetchDetails = async () => {
            setLoading(true);
            setError(null);
            try {
                const params = new URLSearchParams({
                    settlement_no: settlement.settlement_typ_no || '',
                    cli_code: settlement.cli_code || '',
                    segment: effectiveSegment,
                    tm_cp_code: settlement.tm_cp_code || '',
                });

                const res = await fetch(`/api/margins/settlement-securities?${params.toString()}`);
                if (!res.ok) {
                    throw new Error(`Failed to load details: ${res.statusText}`);
                }
                const json = await res.json();
                if (json.status === 'success' && Array.isArray(json.data)) {
                    setSecurities(json.data);
                } else {
                    setSecurities([]);
                }
            } catch (err: any) {
                console.error('Error fetching settlement securities details:', err);
                setError(
                    formatClientError(
                        'Unable to fetch underlying security breakdown.',
                        err,
                        Boolean(appDebug)
                    )
                );
            } finally {
                setLoading(false);
            }
        };

        fetchDetails();
    }, [isOpen, settlement, effectiveSegment]);

    // Handle Escape key to close
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && isOpen) {
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen || !settlement) return null;

    // Filter securities based on search query
    const filteredSecurities = securities.filter((s) => {
        if (!searchFilter.trim()) return true;
        const q = searchFilter.toLowerCase();
        return (
            (s.symb_ser && s.symb_ser.toLowerCase().includes(q)) ||
            (s.cli_code && s.cli_code.toLowerCase().includes(q))
        );
    });

    // Compute totals for table footer
    interface SettlementTotals {
        buyQty: number;
        buyVal: number;
        buyMargin: number;
        sellQty: number;
        sellVal: number;
        sellMargin: number;
        netQty: number;
        netVal: number;
        obligation: number;
        lendFee: number;
        icmtm: number;
        epiQty: number;
        epiFunds: number;
        totalMargin: number;
    }

    const totals = filteredSecurities.reduce<SettlementTotals>(
        (acc, row) => {
            acc.buyQty += Number(row.buy_qty) || 0;
            acc.buyVal += Number(row.buy_value) || 0;
            acc.buyMargin += Number(row.buy_margin) || 0;
            acc.sellQty += Number(row.sell_qty) || 0;
            acc.sellVal += Number(row.sell_value) || 0;
            acc.sellMargin += Number(row.sell_margin) || 0;
            acc.netQty += Number(row.net_qty) || 0;
            acc.netVal += Number(row.net_val) || 0;
            acc.obligation += Number(row.obligation) || 0;
            acc.lendFee += Number(row.lend_fee) || 0;
            acc.icmtm += Number(row.icmtm) || 0;
            acc.epiQty += Number(row.epi_qty) || 0;
            acc.epiFunds += Number(row.epi_funds) || 0;
            acc.totalMargin += Number(row.total_margin) || 0;
            return acc;
        },
        {
            buyQty: 0,
            buyVal: 0,
            buyMargin: 0,
            sellQty: 0,
            sellVal: 0,
            sellMargin: 0,
            netQty: 0,
            netVal: 0,
            obligation: 0,
            lendFee: 0,
            icmtm: 0,
            epiQty: 0,
            epiFunds: 0,
            totalMargin: 0,
        }
    );

    // Export security breakdown to CSV
    const exportCsv = () => {
        if (filteredSecurities.length === 0) return;
        let headers: string[] = [];
        let rows: (string | number)[][] = [];

        if (isSlb) {
            headers = ['Symbol & Series', 'Client Code', 'Buy Qty', 'Buy Margin', 'Sell Qty', 'Sell Margin', 'Obligation', 'Lend Fee', 'Total Margin'];
            rows = filteredSecurities.map((s) => [
                s.symb_ser || '',
                s.cli_code || '',
                Number(s.buy_qty) || 0,
                Number(s.buy_margin) || 0,
                Number(s.sell_qty) || 0,
                Number(s.sell_margin) || 0,
                Number(s.obligation) || 0,
                Number(s.lend_fee) || 0,
                Number(s.total_margin) || 0,
            ]);
        } else {
            headers = ['Symbol & Series', 'Buy Qty', 'Buy Value', 'Sell Qty', 'Sell Value', 'Net Qty', 'Net Value', 'ICMTM', 'EPI Qty', 'EPI Funds', 'Upfront Margin'];
            rows = filteredSecurities.map((s) => [
                s.symb_ser || '',
                Number(s.buy_qty) || 0,
                Number(s.buy_value) || 0,
                Number(s.sell_qty) || 0,
                Number(s.sell_value) || 0,
                Number(s.net_qty) || 0,
                Number(s.net_val) || 0,
                Number(s.icmtm) || 0,
                Number(s.epi_qty) || 0,
                Number(s.epi_funds) || 0,
                Number(s.total_margin) || 0,
            ]);
        }

        const csvContent = 'data:text/csv;charset=utf-8,' +
            [headers.join(','), ...rows.map(e => e.map(val => `"${val}"`).join(','))].join('\n');
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement('a');
        link.setAttribute('href', encodedUri);
        link.setAttribute('download', `Settlement_${settlement.settlement_typ_no}_${settlement.cli_code || 'Detail'}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto transition-opacity animate-in fade-in duration-200 ${
            isModern
                ? 'bg-slate-900/60 dark:bg-black/80 backdrop-blur-xs'
                : 'bg-black/60 backdrop-blur-xs'
        }`}>
            {/* Modal Card */}
            <div
                className={`relative w-full max-w-5xl overflow-hidden flex flex-col max-h-[90vh] shadow-2xl ${
                    isModern
                        ? 'bg-card text-card-foreground border border-border/80 rounded-xl'
                        : 'bg-white text-slate-900 border border-slate-300 rounded-lg'
                }`}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                {isModern ? (
                    <div className="px-6 py-4 flex items-center justify-between border-b border-border/60 bg-muted/30">
                        <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center text-primary border border-primary/20 shrink-0">
                                <Layers className="w-5 h-5" />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <h2 className="text-base font-bold tracking-tight text-foreground">
                                        Settlement Margin Details
                                    </h2>
                                    <Badge variant="outline" className="text-[10px] uppercase font-semibold px-2 py-0.5 bg-primary/10 text-primary border-primary/30">
                                        {effectiveSegment.toUpperCase()}
                                    </Badge>
                                </div>
                                <div className="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-2">
                                    <span>Settlement: <span className="font-mono font-bold text-foreground">{settlement.settlement_typ_no}</span></span>
                                    <span className="text-border">•</span>
                                    <span>Client: <span className="font-bold text-foreground">{settlement.cli_code || 'N/A'}</span></span>
                                    <span className="text-border">•</span>
                                    <span>TM: <span className="font-semibold text-foreground">{settlement.tm_cp_code || '-'}</span></span>
                                </div>
                            </div>
                        </div>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={onClose}
                            className="h-8 w-8 rounded-md text-muted-foreground hover:text-foreground"
                            title="Close (Esc)"
                        >
                            <X className="w-4 h-4" />
                        </Button>
                    </div>
                ) : (
                    <div className="px-5 py-3.5 flex items-center justify-between border-b bg-[#800000] text-white border-amber-900">
                        <div className="flex items-center gap-2.5">
                            <Layers className="w-5 h-5 text-amber-200" />
                            <div>
                                <h2 className="font-bold text-sm tracking-wide flex items-center gap-2 text-white">
                                    <span>SETTLEMENT MARGIN DETAILS</span>
                                    <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-white/20 text-white border border-white/30">
                                        {effectiveSegment.toUpperCase()}
                                    </span>
                                </h2>
                                <p className="text-[11px] text-amber-100">
                                    Settlement No: <span className="font-bold underline decoration-amber-300">{settlement.settlement_typ_no}</span> &nbsp;|&nbsp; 
                                    Client Code: <span className="font-bold">{settlement.cli_code || 'N/A'}</span> &nbsp;|&nbsp; 
                                    TM Code: <span className="font-semibold">{settlement.tm_cp_code || '-'}</span>
                                </p>
                            </div>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-1.5 rounded-md text-white/80 hover:text-white hover:bg-white/20 transition-colors"
                            title="Close (Esc)"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                )}

                {/* Body Content */}
                <div className={`p-6 overflow-y-auto space-y-6 ${isModern ? 'bg-background/50' : 'bg-white'}`}>
                    {/* Settlement Margin Overview Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                        <div
                            className={`p-3.5 rounded-lg border transition-all ${
                                isModern
                                    ? 'bg-muted/20 border-border/70 backdrop-blur-xs shadow-2xs'
                                    : 'bg-slate-50 border-slate-200'
                            }`}
                        >
                            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                                Total Settlement Margin
                            </span>
                            <span className="text-xl font-bold text-indigo-700 dark:text-indigo-400 mt-1 block tabular-nums">
                                ₹{Number(settlement.total_margins)?.toLocaleString() || 0}
                            </span>
                        </div>

                        {isSlb ? (
                            <>
                                <div
                                    className={`p-3.5 rounded-lg border ${
                                        isModern
                                            ? 'bg-muted/20 border-border/70 backdrop-blur-xs shadow-2xs'
                                            : 'bg-slate-50 border-slate-200'
                                    }`}
                                >
                                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                                        Buy Margin
                                    </span>
                                    <span className="text-xl font-bold text-foreground mt-1 block tabular-nums">
                                        ₹{Number(settlement.buy_margin)?.toLocaleString() || 0}
                                    </span>
                                </div>
                                <div
                                    className={`p-3.5 rounded-lg border ${
                                        isModern
                                            ? 'bg-muted/20 border-border/70 backdrop-blur-xs shadow-2xs'
                                            : 'bg-slate-50 border-slate-200'
                                    }`}
                                >
                                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                                        Sell Margin
                                    </span>
                                    <span className="text-xl font-bold text-foreground mt-1 block tabular-nums">
                                        ₹{Number(settlement.sell_margin)?.toLocaleString() || 0}
                                    </span>
                                </div>
                                <div
                                    className={`p-3.5 rounded-lg border ${
                                        isModern
                                            ? 'bg-muted/20 border-border/70 backdrop-blur-xs shadow-2xs'
                                            : 'bg-slate-50 border-slate-200'
                                    }`}
                                >
                                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                                        Lend Fee
                                    </span>
                                    <span className="text-xl font-bold text-foreground mt-1 block tabular-nums">
                                        ₹{Number(settlement.lend_fee)?.toLocaleString() || 0}
                                    </span>
                                </div>
                            </>
                        ) : (
                            <>
                                <div
                                    className={`p-3.5 rounded-lg border ${
                                        isModern
                                            ? 'bg-muted/20 border-border/70 backdrop-blur-xs shadow-2xs'
                                            : 'bg-slate-50 border-slate-200'
                                    }`}
                                >
                                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                                        Upfront Margin
                                    </span>
                                    <span className="text-xl font-bold text-foreground mt-1 block tabular-nums">
                                        ₹{Number(settlement.upfront_margin)?.toLocaleString() || 0}
                                    </span>
                                </div>
                                <div
                                    className={`p-3.5 rounded-lg border ${
                                        isModern
                                            ? 'bg-muted/20 border-border/70 backdrop-blur-xs shadow-2xs'
                                            : 'bg-slate-50 border-slate-200'
                                    }`}
                                >
                                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                                        ICMTM
                                    </span>
                                    <span className="text-xl font-bold text-foreground mt-1 block tabular-nums">
                                        ₹{Number(settlement.icmtm)?.toLocaleString() || 0}
                                    </span>
                                </div>
                                <div
                                    className={`p-3.5 rounded-lg border ${
                                        isModern
                                            ? 'bg-muted/20 border-border/70 backdrop-blur-xs shadow-2xs'
                                            : 'bg-slate-50 border-slate-200'
                                    }`}
                                >
                                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                                        MTM Loss
                                    </span>
                                    <span className="text-xl font-bold text-rose-600 dark:text-rose-400 mt-1 block tabular-nums">
                                        ₹{Number(settlement.mtm_loss)?.toLocaleString() || 0}
                                    </span>
                                </div>
                            </>
                        )}
                    </div>

                    {/* Underlying Securities Table Section */}
                    <div>
                        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 mb-3">
                            <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                                <h3 className="font-bold text-xs uppercase tracking-wider text-foreground">
                                    Underlying Securities Breakdown ({securities.length} {securities.length === 1 ? 'Record' : 'Records'})
                                </h3>
                            </div>

                            <div className="flex items-center gap-2">
                                {securities.length > 3 && (
                                    <div className="relative">
                                        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                        <input
                                            type="text"
                                            placeholder="Filter scrip..."
                                            value={searchFilter}
                                            onChange={(e) => setSearchFilter(e.target.value)}
                                            className={`text-xs pl-8 pr-3 py-1.5 rounded-md border outline-none ${
                                                isModern
                                                    ? 'bg-background border-border text-foreground focus:ring-1 focus:ring-primary w-44'
                                                    : 'bg-white border-slate-300 text-slate-800 focus:border-amber-700'
                                            }`}
                                        />
                                    </div>
                                )}
                                {securities.length > 0 && (
                                    isModern ? (
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={exportCsv}
                                            className="h-8 gap-1.5 text-xs font-semibold"
                                        >
                                            <FileDown className="w-3.5 h-3.5" /> Export CSV
                                        </Button>
                                    ) : (
                                        <button
                                            onClick={exportCsv}
                                            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border transition-colors bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300"
                                        >
                                            <FileDown className="w-3.5 h-3.5" /> Export CSV
                                        </button>
                                    )
                                )}
                            </div>
                        </div>

                        {loading ? (
                            <div className="flex flex-col items-center justify-center p-12 border border-border/70 rounded-xl bg-muted/10">
                                <Loader2 className="w-7 h-7 text-primary animate-spin mb-2" />
                                <span className="text-xs text-muted-foreground font-medium">Fetching underlying security breakdown...</span>
                            </div>
                        ) : error ? (
                            <div className="p-4 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs flex items-center gap-2">
                                <AlertCircle className="w-4 h-4 shrink-0" />
                                <span>{error}</span>
                            </div>
                        ) : filteredSecurities.length > 0 ? (
                            <div className={`overflow-x-auto max-h-80 shadow-2xs ${
                                isModern
                                    ? 'border border-border/70 rounded-xl bg-card'
                                    : 'border border-slate-300 rounded shadow-xs'
                            }`}>
                                <table className={`w-full text-xs text-left ${isModern ? '' : 'border-collapse'}`}>
                                    <thead className={`sticky top-0 z-10 ${
                                        isModern
                                            ? 'bg-slate-100/90 dark:bg-muted/80 text-slate-700 dark:text-slate-200 uppercase tracking-wider font-bold border-b border-slate-300 dark:border-border text-[11px]'
                                            : 'bg-[#800000] text-white'
                                    }`}>
                                        {isSlb ? (
                                            <tr>
                                                <th className={`${isModern ? 'px-4 py-3 text-center' : 'border border-slate-400 px-3 py-2 text-center text-[10px] font-semibold'}`}>SYMBOL & SERIES</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>BUY QTY</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>BUY MARGIN</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>SELL QTY</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>SELL MARGIN</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>OBLIGATION</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>LEND FEE</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right text-indigo-700 dark:text-indigo-400' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold bg-[#600000]'}`}>TOTAL MARGIN</th>
                                            </tr>
                                        ) : (
                                            <tr>
                                                <th className={`${isModern ? 'px-4 py-3 text-center' : 'border border-slate-400 px-3 py-2 text-center text-[10px] font-semibold'}`}>SYMBOL & SERIES</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>BUY QTY</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>BUY VALUE</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>SELL QTY</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>SELL VALUE</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>NET QTY</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>NET VALUE</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>ICMTM</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>EPI QTY</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold'}`}>EPI FUNDS</th>
                                                <th className={`${isModern ? 'px-4 py-3 text-right text-indigo-700 dark:text-indigo-400' : 'border border-slate-400 px-3 py-2 text-right text-[10px] font-semibold bg-[#600000]'}`}>UPFRONT MARGIN</th>
                                            </tr>
                                        )}
                                    </thead>
                                    <tbody className={isModern ? 'divide-y divide-slate-200 dark:divide-border/60 bg-white dark:bg-transparent' : 'divide-y divide-slate-200'}>
                                        {filteredSecurities.map((row, idx) => (
                                            <tr
                                                key={idx}
                                                className={`transition-colors ${
                                                    isModern
                                                        ? 'hover:bg-slate-50/80 dark:hover:bg-muted/30'
                                                        : (idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60') + ' hover:bg-emerald-50/40'
                                                }`}
                                            >
                                                {isSlb ? (
                                                    <>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-center font-bold text-slate-900 dark:text-slate-100' : 'border border-slate-300 px-3 py-2 text-center font-bold text-slate-800 bg-slate-50/50'}`}>
                                                            {isModern ? (
                                                                <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-muted/60 border border-slate-200 dark:border-border/60">
                                                                    {row.symb_ser}
                                                                </span>
                                                            ) : (
                                                                row.symb_ser
                                                            )}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            {Number(row.buy_qty)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            ₹{Number(row.buy_margin)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            {Number(row.sell_qty)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            ₹{Number(row.sell_margin)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            ₹{Number(row.obligation)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            ₹{Number(row.lend_fee)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400' : 'border border-slate-300 px-3 py-2 text-right tabular-nums font-bold text-indigo-700 bg-indigo-50/20'}`}>
                                                            ₹{Number(row.total_margin)?.toLocaleString()}
                                                        </td>
                                                    </>
                                                ) : (
                                                    <>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-center font-bold text-slate-900 dark:text-slate-100' : 'border border-slate-300 px-3 py-2 text-center font-bold text-slate-800 bg-slate-50/50'}`}>
                                                            {isModern ? (
                                                                <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-muted/60 border border-slate-200 dark:border-border/60">
                                                                    {row.symb_ser}
                                                                </span>
                                                            ) : (
                                                                row.symb_ser
                                                            )}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            {Number(row.buy_qty)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            ₹{Number(row.buy_value)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            {Number(row.sell_qty)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            ₹{Number(row.sell_value)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100' : 'border border-slate-300 px-3 py-2 text-right tabular-nums font-semibold'}`}>
                                                            {Number(row.net_qty)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums font-medium ' + (Number(row.net_val) < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300') : 'border border-slate-300 px-3 py-2 text-right tabular-nums ' + (Number(row.net_val) < 0 ? 'text-red-600' : 'text-slate-700')}`}>
                                                            ₹{Number(row.net_val)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            ₹{Number(row.icmtm)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            {Number(row.epi_qty)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300' : 'border border-slate-300 px-3 py-2 text-right tabular-nums'}`}>
                                                            ₹{Number(row.epi_funds)?.toLocaleString()}
                                                        </td>
                                                        <td className={`${isModern ? 'px-4 py-2.5 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400' : 'border border-slate-300 px-3 py-2 text-right tabular-nums font-bold text-indigo-700 bg-indigo-50/20'}`}>
                                                            ₹{Number(row.total_margin)?.toLocaleString()}
                                                        </td>
                                                    </>
                                                )}
                                            </tr>
                                        ))}
                                    </tbody>
                                    {/* Footer with Totals */}
                                    <tfoot className={`${
                                        isModern
                                            ? 'bg-slate-100/90 dark:bg-muted/80 font-bold text-slate-900 dark:text-slate-100 border-t-2 border-slate-300 dark:border-border'
                                            : 'bg-slate-100 font-bold text-slate-800 border-t-2 border-slate-400'
                                    }`}>
                                        {isSlb ? (
                                            <tr>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-center uppercase text-[10px] text-muted-foreground' : 'border border-slate-300 px-3 py-2 text-center uppercase text-[10px]'}`}>TOTAL</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>{totals.buyQty.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>₹{totals.buyMargin.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>{totals.sellQty.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>₹{totals.sellMargin.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>₹{totals.obligation.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>₹{totals.lendFee.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right text-indigo-700 dark:text-indigo-400' : 'border border-slate-300 px-3 py-2 text-right text-indigo-700'}`}>₹{totals.totalMargin.toLocaleString()}</td>
                                            </tr>
                                        ) : (
                                            <tr>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-center uppercase text-[10px] text-muted-foreground' : 'border border-slate-300 px-3 py-2 text-center uppercase text-[10px]'}`}>TOTAL</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>{totals.buyQty.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>₹{totals.buyVal.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>{totals.sellQty.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>₹{totals.sellVal.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>{totals.netQty.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>₹{totals.netVal.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>₹{totals.icmtm.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>{totals.epiQty.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-2 text-right'}`}>₹{totals.epiFunds.toLocaleString()}</td>
                                                <td className={`${isModern ? 'px-4 py-2.5 text-right text-indigo-700 dark:text-indigo-400' : 'border border-slate-300 px-3 py-2 text-right text-indigo-700'}`}>₹{totals.totalMargin.toLocaleString()}</td>
                                            </tr>
                                        )}
                                    </tfoot>
                                </table>
                            </div>
                        ) : (
                            <div className="p-8 text-center border border-dashed border-border rounded-xl bg-muted/10">
                                <AlertCircle className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                                <p className="text-xs font-semibold text-foreground">
                                    No individual scrip records found for this settlement.
                                </p>
                                <p className="text-[11px] text-muted-foreground mt-1 max-w-md mx-auto">
                                    This margin obligation is recorded as an aggregate settlement batch figure.
                                </p>
                            </div>
                        )}
                    </div>
                </div>

                {/* Footer */}
                <div
                    className={`px-6 py-3.5 border-t flex items-center justify-between ${
                        isModern ? 'bg-muted/30 border-border/60' : 'bg-slate-50 border-slate-200'
                    }`}
                >
                    <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                        Press <kbd className="px-1.5 py-0.5 rounded border border-border bg-muted text-[10px] font-mono shadow-2xs">Esc</kbd> to close
                    </span>
                    {isModern ? (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={onClose}
                            className="px-5 font-semibold text-xs"
                        >
                            Close
                        </Button>
                    ) : (
                        <button
                            onClick={onClose}
                            className="px-4 py-1.5 rounded text-xs font-semibold bg-[#800000] text-white hover:bg-amber-900 shadow-xs"
                        >
                            Close
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
