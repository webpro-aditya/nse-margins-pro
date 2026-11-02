import React, { useState, useEffect } from 'react';
import { X, TrendingUp, TrendingDown, Layers, Copy, Check, ShieldCheck } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Badge } from '@/Components/ui/badge';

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

interface SecurityDetailModalProps {
    isOpen: boolean;
    onClose: () => void;
    security: SecurityRowData | null;
    segment?: string;
    isModern?: boolean;
}

export default function SecurityDetailModal({
    isOpen,
    onClose,
    security: initialSecurity,
    segment: propSegment,
    isModern = false,
}: SecurityDetailModalProps) {
    const [currentSecurity, setCurrentSecurity] = useState<SecurityRowData | null>(initialSecurity);
    const [relatedSecurities, setRelatedSecurities] = useState<SecurityRowData[]>([]);
    const [loadingRelated, setLoadingRelated] = useState<boolean>(false);
    const [copied, setCopied] = useState<boolean>(false);

    // Sync initialSecurity to state
    useEffect(() => {
        setCurrentSecurity(initialSecurity);
    }, [initialSecurity]);

    const effectiveSegment = (currentSecurity?.segment || propSegment || 'CM').toLowerCase();
    const isSlb = effectiveSegment === 'slb';

    // Fetch companion securities for the same client & settlement
    useEffect(() => {
        if (!isOpen || !currentSecurity) {
            setRelatedSecurities([]);
            return;
        }

        const fetchRelated = async () => {
            if (!currentSecurity.settlement_typ_no || !currentSecurity.cli_code) return;
            setLoadingRelated(true);
            try {
                const params = new URLSearchParams({
                    settlement_no: currentSecurity.settlement_typ_no || '',
                    cli_code: currentSecurity.cli_code || '',
                    segment: effectiveSegment,
                    tm_cp_code: currentSecurity.tm_cp_code || '',
                });

                const res = await fetch(`/api/margins/settlement-securities?${params.toString()}`);
                if (res.ok) {
                    const json = await res.json();
                    if (json.status === 'success' && Array.isArray(json.data)) {
                        setRelatedSecurities(json.data);
                    }
                }
            } catch (err) {
                console.error('Failed to fetch companion securities:', err);
            } finally {
                setLoadingRelated(false);
            }
        };

        fetchRelated();
    }, [isOpen, currentSecurity?.settlement_typ_no, currentSecurity?.cli_code, effectiveSegment]);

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

    if (!isOpen || !currentSecurity) return null;

    const buyQty = Number(currentSecurity.buy_qty) || 0;
    const buyVal = Number(currentSecurity.buy_value) || 0;
    const avgBuyPrice = buyQty > 0 ? (buyVal / buyQty).toFixed(2) : null;

    const sellQty = Number(currentSecurity.sell_qty) || 0;
    const sellVal = Number(currentSecurity.sell_value) || 0;
    const avgSellPrice = sellQty > 0 ? (sellVal / sellQty).toFixed(2) : null;

    const netQty = Number(currentSecurity.net_qty) || 0;
    const netVal = Number(currentSecurity.net_val) || 0;

    const totalMargin = Number(currentSecurity.total_margin) || 0;
    const icmtm = Number(currentSecurity.icmtm) || 0;
    const eodMtm = Number(currentSecurity.eod_mtm) || 0;
    const epiQty = Number(currentSecurity.epi_qty) || 0;
    const epiFunds = Number(currentSecurity.epi_funds) || 0;
    const obligation = Number(currentSecurity.obligation) || 0;
    const lendFee = Number(currentSecurity.lend_fee) || 0;

    // Position status
    let positionStatus = 'Squared Off';
    let positionStatusClass = 'bg-slate-100 text-slate-700 border-slate-300';
    if (netQty > 0) {
        positionStatus = 'Long (Buy Open)';
        positionStatusClass = 'bg-emerald-50 text-emerald-700 border-emerald-300';
    } else if (netQty < 0) {
        positionStatus = 'Short (Sell Open)';
        positionStatusClass = 'bg-rose-50 text-rose-700 border-rose-300';
    }

    // Copy summary text to clipboard
    const copySummary = () => {
        const text = `SECURITY MARGIN BREAKDOWN
Symbol: ${currentSecurity.symb_ser}
Client Code: ${currentSecurity.cli_code || 'N/A'}
Settlement: ${currentSecurity.settlement_typ_no}
Segment: ${effectiveSegment.toUpperCase()}
------------------------------------
Total Upfront Margin: ₹${totalMargin.toLocaleString()}
Net Position: ${netQty} shares (₹${netVal.toLocaleString()})
Buy: ${buyQty} shares @ ₹${buyVal.toLocaleString()} ${avgBuyPrice ? `(Avg ₹${avgBuyPrice})` : ''}
Sell: ${sellQty} shares @ ₹${sellVal.toLocaleString()} ${avgSellPrice ? `(Avg ₹${avgSellPrice})` : ''}
Early Pay-In (EPI): ${epiQty} shares | ₹${epiFunds.toLocaleString()}
ICMTM: ₹${icmtm.toLocaleString()} | EOD MTM: ₹${eodMtm.toLocaleString()}`;

        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto transition-opacity animate-in fade-in duration-200 ${
            isModern
                ? 'bg-slate-900/60 dark:bg-black/80 backdrop-blur-xs'
                : 'bg-black/60 backdrop-blur-xs'
        }`}>
            {/* Modal Dialog Card */}
            <div
                className={`relative w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh] shadow-2xl ${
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
                                        Security Margin Details
                                    </h2>
                                    <Badge variant="outline" className="text-[10px] uppercase font-semibold px-2 py-0.5 bg-primary/10 text-primary border-primary/30">
                                        {effectiveSegment.toUpperCase()}
                                    </Badge>
                                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                                        {currentSecurity.symb_ser}
                                    </span>
                                </div>
                                <div className="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-2">
                                    <span>Client: <span className="font-bold text-foreground">{currentSecurity.cli_code || 'N/A'}</span></span>
                                    <span className="text-border">•</span>
                                    <span>Settlement: <span className="font-mono font-bold text-foreground">{currentSecurity.settlement_typ_no}</span></span>
                                    <span className="text-border">•</span>
                                    <span>TM: <span className="font-semibold text-foreground">{currentSecurity.tm_cp_code || '-'}</span></span>
                                </div>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={copySummary}
                                className="h-8 gap-1.5 text-xs font-semibold"
                                title="Copy summary to clipboard"
                            >
                                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                                <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
                            </Button>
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
                    </div>
                ) : (
                    <div className="px-5 py-3.5 flex items-center justify-between border-b bg-[#800000] text-white border-amber-900">
                        <div className="flex items-center gap-2.5">
                            <Layers className="w-5 h-5 text-amber-200" />
                            <div>
                                <h2 className="font-bold text-sm tracking-wide flex items-center gap-2 text-white">
                                    <span>SECURITY MARGIN DETAILS</span>
                                    <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-white/20 text-white border border-white/30">
                                        {effectiveSegment.toUpperCase()}
                                    </span>
                                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-emerald-600/90 text-white shadow-xs">
                                        {currentSecurity.symb_ser}
                                    </span>
                                </h2>
                                <p className="text-[11px] text-amber-100">
                                    Client: <span className="font-bold">{currentSecurity.cli_code || 'N/A'}</span> &nbsp;|&nbsp; 
                                    Settlement: <span className="font-bold underline decoration-amber-300">{currentSecurity.settlement_typ_no}</span> &nbsp;|&nbsp; 
                                    TM: <span className="font-semibold">{currentSecurity.tm_cp_code || '-'}</span>
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <button
                                onClick={copySummary}
                                className="p-1.5 rounded-md text-xs inline-flex items-center gap-1 transition-colors text-white/80 hover:text-white hover:bg-white/20"
                                title="Copy summary to clipboard"
                            >
                                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                                <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button
                                onClick={onClose}
                                className="p-1.5 rounded-md transition-colors text-white/80 hover:text-white hover:bg-white/20"
                                title="Close (Esc)"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                    </div>
                )}

                {/* Body Content */}
                <div className={`p-6 overflow-y-auto space-y-5 ${isModern ? 'bg-background/50' : 'bg-white'}`}>
                    {/* Key Metrics Ribbon */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                        <div className={`p-3.5 rounded-lg border transition-all ${
                            isModern ? 'bg-muted/20 border-border/70 backdrop-blur-xs shadow-2xs' : 'bg-slate-50 border-slate-200'
                        }`}>
                            <span className="text-[11px] font-semibold text-muted-foreground uppercase block tracking-wider">
                                {isSlb ? 'Total Margin' : 'Upfront Margin'}
                            </span>
                            <span className="text-xl font-bold text-indigo-700 dark:text-indigo-400 mt-1 block tabular-nums">
                                ₹{totalMargin.toLocaleString()}
                            </span>
                        </div>

                        <div className={`p-3.5 rounded-lg border transition-all ${
                            isModern ? 'bg-muted/20 border-border/70 backdrop-blur-xs shadow-2xs' : 'bg-slate-50 border-slate-200'
                        }`}>
                            <span className="text-[11px] font-semibold text-muted-foreground uppercase block tracking-wider">
                                Net Position
                            </span>
                            <div className="mt-1 flex items-baseline gap-1.5">
                                <span className="text-xl font-bold text-foreground tabular-nums">
                                    {netQty.toLocaleString()}
                                </span>
                                <span className="text-xs text-muted-foreground">shares</span>
                            </div>
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border inline-block mt-1 ${
                                isModern
                                    ? netQty > 0
                                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                                        : netQty < 0
                                            ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30'
                                            : 'bg-muted text-muted-foreground border-border'
                                    : positionStatusClass
                            }`}>
                                {positionStatus}
                            </span>
                        </div>

                        <div className={`p-3.5 rounded-lg border transition-all ${
                            isModern ? 'bg-muted/20 border-border/70 backdrop-blur-xs shadow-2xs' : 'bg-slate-50 border-slate-200'
                        }`}>
                            <span className="text-[11px] font-semibold text-muted-foreground uppercase block tracking-wider">
                                Net Value (₹)
                            </span>
                            <span className={`text-xl font-bold mt-1 block tabular-nums ${
                                netVal < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'
                            }`}>
                                ₹{netVal.toLocaleString()}
                            </span>
                            <span className="text-[10px] text-muted-foreground block mt-0.5">
                                {netVal < 0 ? 'Payable (Debit)' : netVal > 0 ? 'Receivable (Credit)' : 'Balanced'}
                            </span>
                        </div>

                        <div className={`p-3.5 rounded-lg border transition-all ${
                            isModern ? 'bg-muted/20 border-border/70 backdrop-blur-xs shadow-2xs' : 'bg-slate-50 border-slate-200'
                        }`}>
                            <span className="text-[11px] font-semibold text-muted-foreground uppercase block tracking-wider">
                                Early Pay-In (EPI)
                            </span>
                            <span className="text-xl font-bold text-foreground mt-1 block tabular-nums">
                                {epiQty.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">shares</span>
                            </span>
                            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 block mt-0.5">
                                Funds: ₹{epiFunds.toLocaleString()}
                            </span>
                        </div>
                    </div>

                    {/* Detailed Side-by-Side Trade Analysis */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Buy Side Card */}
                        <div className={`p-4 rounded-xl border ${
                            isModern
                                ? 'bg-emerald-500/5 border-emerald-500/20 dark:bg-emerald-950/20 dark:border-emerald-800/30'
                                : 'bg-emerald-50/40 border-emerald-200'
                        }`}>
                            <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-emerald-500/20 dark:border-emerald-800/30">
                                <span className="font-bold text-xs uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                                    <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> BUY POSITION
                                </span>
                                {isModern ? (
                                    <Badge variant="outline" className="text-xs font-mono font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30">
                                        {buyQty.toLocaleString()} Qty
                                    </Badge>
                                ) : (
                                    <span className="text-xs font-mono font-bold text-emerald-700">
                                        {buyQty.toLocaleString()} Qty
                                    </span>
                                )}
                            </div>
                            <dl className="space-y-2 text-xs">
                                <div className={`flex justify-between py-1 border-b ${isModern ? 'border-border/40' : 'border-emerald-100'}`}>
                                    <dt className={isModern ? 'text-muted-foreground' : 'text-slate-600'}>Total Buy Quantity:</dt>
                                    <dd className={`font-bold tabular-nums ${isModern ? 'text-foreground' : 'text-slate-900'}`}>{buyQty.toLocaleString()}</dd>
                                </div>
                                <div className={`flex justify-between py-1 border-b ${isModern ? 'border-border/40' : 'border-emerald-100'}`}>
                                    <dt className={isModern ? 'text-muted-foreground' : 'text-slate-600'}>Total Buy Value:</dt>
                                    <dd className={`font-bold tabular-nums ${isModern ? 'text-foreground' : 'text-slate-900'}`}>₹{buyVal.toLocaleString()}</dd>
                                </div>
                                <div className={`flex justify-between py-1 border-b ${isModern ? 'border-border/40' : 'border-emerald-100'}`}>
                                    <dt className={isModern ? 'text-muted-foreground' : 'text-slate-600'}>Avg. Buy Execution Price:</dt>
                                    <dd className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                        {avgBuyPrice ? `₹${avgBuyPrice}` : '-'}
                                    </dd>
                                </div>
                                {isSlb && (
                                    <div className="flex justify-between py-1">
                                        <dt className={isModern ? 'text-muted-foreground' : 'text-slate-600'}>SLB Buy Margin:</dt>
                                        <dd className="font-bold text-indigo-700 dark:text-indigo-400 tabular-nums">
                                            ₹{Number(currentSecurity.buy_margin || 0).toLocaleString()}
                                        </dd>
                                    </div>
                                )}
                            </dl>
                        </div>

                        {/* Sell Side Card */}
                        <div className={`p-4 rounded-xl border ${
                            isModern
                                ? 'bg-rose-500/5 border-rose-500/20 dark:bg-rose-950/20 dark:border-rose-800/30'
                                : 'bg-rose-50/40 border-rose-200'
                        }`}>
                            <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-rose-500/20 dark:border-rose-800/30">
                                <span className="font-bold text-xs uppercase tracking-wider text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                                    <TrendingDown className="w-4 h-4 text-rose-600 dark:text-rose-400" /> SELL POSITION
                                </span>
                                {isModern ? (
                                    <Badge variant="outline" className="text-xs font-mono font-bold bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30">
                                        {sellQty.toLocaleString()} Qty
                                    </Badge>
                                ) : (
                                    <span className="text-xs font-mono font-bold text-rose-700">
                                        {sellQty.toLocaleString()} Qty
                                    </span>
                                )}
                            </div>
                            <dl className="space-y-2 text-xs">
                                <div className={`flex justify-between py-1 border-b ${isModern ? 'border-border/40' : 'border-rose-100'}`}>
                                    <dt className={isModern ? 'text-muted-foreground' : 'text-slate-600'}>Total Sell Quantity:</dt>
                                    <dd className={`font-bold tabular-nums ${isModern ? 'text-foreground' : 'text-slate-900'}`}>{sellQty.toLocaleString()}</dd>
                                </div>
                                <div className={`flex justify-between py-1 border-b ${isModern ? 'border-border/40' : 'border-rose-100'}`}>
                                    <dt className={isModern ? 'text-muted-foreground' : 'text-slate-600'}>Total Sell Value:</dt>
                                    <dd className={`font-bold tabular-nums ${isModern ? 'text-foreground' : 'text-slate-900'}`}>₹{sellVal.toLocaleString()}</dd>
                                </div>
                                <div className={`flex justify-between py-1 border-b ${isModern ? 'border-border/40' : 'border-rose-100'}`}>
                                    <dt className={isModern ? 'text-muted-foreground' : 'text-slate-600'}>Avg. Sell Execution Price:</dt>
                                    <dd className="font-mono font-semibold text-rose-700 dark:text-rose-400">
                                        {avgSellPrice ? `₹${avgSellPrice}` : '-'}
                                    </dd>
                                </div>
                                {isSlb && (
                                    <div className="flex justify-between py-1">
                                        <dt className={isModern ? 'text-muted-foreground' : 'text-slate-600'}>SLB Sell Margin:</dt>
                                        <dd className="font-bold text-indigo-700 dark:text-indigo-400 tabular-nums">
                                            ₹{Number(currentSecurity.sell_margin || 0).toLocaleString()}
                                        </dd>
                                    </div>
                                )}
                            </dl>
                        </div>
                    </div>

                    {/* Risk & Margin Breakdown Grid */}
                    <div className={`p-4 rounded-xl border ${
                        isModern ? 'bg-muted/20 border-border/70 backdrop-blur-xs' : 'bg-slate-50 border-slate-200'
                    }`}>
                        <h3 className="font-bold text-xs uppercase tracking-wider text-foreground mb-3 flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-primary" /> Risk & Margin Attributes
                        </h3>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                            <div className={`p-2.5 rounded-lg border ${
                                isModern ? 'bg-card border-border/60' : 'bg-white border-slate-200'
                            }`}>
                                <span className="text-[10px] text-muted-foreground uppercase font-semibold block">Upfront Margin</span>
                                <span className="font-bold text-indigo-700 dark:text-indigo-400 text-sm mt-0.5 block tabular-nums">
                                    ₹{totalMargin.toLocaleString()}
                                </span>
                            </div>
                            <div className={`p-2.5 rounded-lg border ${
                                isModern ? 'bg-card border-border/60' : 'bg-white border-slate-200'
                            }`}>
                                <span className="text-[10px] text-muted-foreground uppercase font-semibold block">ICMTM (Intra-day MTM)</span>
                                <span className="font-bold text-foreground text-sm mt-0.5 block tabular-nums">
                                    ₹{icmtm.toLocaleString()}
                                </span>
                            </div>
                            <div className={`p-2.5 rounded-lg border ${
                                isModern ? 'bg-card border-border/60' : 'bg-white border-slate-200'
                            }`}>
                                <span className="text-[10px] text-muted-foreground uppercase font-semibold block">EOD MTM</span>
                                <span className="font-bold text-foreground text-sm mt-0.5 block tabular-nums">
                                    ₹{eodMtm.toLocaleString()}
                                </span>
                            </div>
                            <div className={`p-2.5 rounded-lg border ${
                                isModern ? 'bg-card border-border/60' : 'bg-white border-slate-200'
                            }`}>
                                <span className="text-[10px] text-muted-foreground uppercase font-semibold block">
                                    {isSlb ? 'Lend Fee' : 'Trade Obligation'}
                                </span>
                                <span className="font-bold text-foreground text-sm mt-0.5 block tabular-nums">
                                    ₹{(isSlb ? lendFee : obligation).toLocaleString()}
                                </span>
                            </div>
                        </div>

                        {/* Early Pay-In Status Note */}
                        {(epiQty > 0 || epiFunds > 0) ? (
                            <div className="mt-3 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
                                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span>
                                    <strong>Early Pay-In Applied:</strong> {epiQty.toLocaleString()} shares (Funds: ₹{epiFunds.toLocaleString()}) have been delivered in advance, providing upfront margin relief.
                                </span>
                            </div>
                        ) : (
                            <div className="mt-3 p-2.5 rounded-lg bg-muted/30 border border-border/60 text-[11px] text-muted-foreground">
                                No Early Pay-In (EPI) recorded for this security. Standard upfront margin obligations apply.
                            </div>
                        )}
                    </div>

                    {/* Companion Securities in Settlement (if client traded multiple scrips) */}
                    {relatedSecurities.length > 1 && (
                        <div>
                            <div className="flex items-center justify-between mb-2.5">
                                <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-primary"></span>
                                    <h3 className="font-bold text-xs uppercase tracking-wider text-foreground">
                                        All Scrips for Client {currentSecurity.cli_code} in Settlement {currentSecurity.settlement_typ_no} ({relatedSecurities.length})
                                    </h3>
                                </div>
                                <span className="text-[11px] text-muted-foreground">
                                    Click any scrip to switch view
                                </span>
                            </div>

                            <div className={`overflow-x-auto max-h-48 shadow-2xs ${
                                isModern
                                    ? 'border border-border/70 rounded-xl bg-card'
                                    : 'border border-slate-300 rounded shadow-xs'
                            }`}>
                                <table className={`w-full text-xs text-left ${isModern ? '' : 'border-collapse'}`}>
                                    <thead className={`sticky top-0 z-10 ${
                                        isModern
                                            ? 'bg-slate-100/90 dark:bg-muted/80 text-slate-700 dark:text-slate-200 uppercase tracking-wider font-bold border-b border-slate-300 dark:border-border text-[11px]'
                                            : 'bg-slate-100 font-bold text-slate-700'
                                    }`}>
                                        <tr>
                                            <th className={`${isModern ? 'px-4 py-2.5 text-center' : 'border border-slate-300 px-3 py-1.5 text-center text-[10px]'}`}>SYMBOL & SERIES</th>
                                            <th className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-1.5 text-right text-[10px]'}`}>BUY QTY</th>
                                            <th className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-1.5 text-right text-[10px]'}`}>SELL QTY</th>
                                            <th className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-1.5 text-right text-[10px]'}`}>NET QTY</th>
                                            <th className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-1.5 text-right text-[10px]'}`}>UPFRONT MARGIN</th>
                                            <th className={`${isModern ? 'px-4 py-2.5 text-right' : 'border border-slate-300 px-3 py-1.5 text-right text-[10px]'}`}>EPI QTY</th>
                                        </tr>
                                    </thead>
                                    <tbody className={isModern ? 'divide-y divide-slate-200 dark:divide-border/60 bg-white dark:bg-transparent' : 'divide-y divide-slate-200'}>
                                        {relatedSecurities.map((item, idx) => {
                                            const isSelected = item.symb_ser === currentSecurity.symb_ser;
                                            return (
                                                <tr
                                                    key={idx}
                                                    onClick={() => setCurrentSecurity(item)}
                                                    className={`cursor-pointer transition-colors ${
                                                        isSelected
                                                            ? isModern
                                                                ? 'bg-primary/10 text-foreground font-semibold'
                                                                : 'bg-indigo-50 font-semibold'
                                                            : isModern
                                                                ? 'hover:bg-slate-50/80 dark:hover:bg-muted/30'
                                                                : 'hover:bg-slate-50'
                                                    }`}
                                                >
                                                    <td className={`${isModern ? 'px-4 py-2 text-center font-bold text-foreground' : 'border border-slate-300 px-3 py-1.5 text-center font-bold text-slate-800'}`}>
                                                        <div className="flex items-center justify-center gap-1.5">
                                                            {isSelected && (
                                                                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                                                            )}
                                                            <span className={isModern ? 'font-mono text-xs' : ''}>{item.symb_ser}</span>
                                                            {isSelected && (
                                                                <Badge variant="outline" className="text-[9px] font-semibold uppercase tracking-wider bg-primary/10 text-primary border-primary/20 px-1 py-0 h-4">
                                                                    Active
                                                                </Badge>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className={`${isModern ? 'px-4 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium' : 'border border-slate-300 px-3 py-1.5 text-right tabular-nums'}`}>
                                                        {Number(item.buy_qty)?.toLocaleString()}
                                                    </td>
                                                    <td className={`${isModern ? 'px-4 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300 font-medium' : 'border border-slate-300 px-3 py-1.5 text-right tabular-nums'}`}>
                                                        {Number(item.sell_qty)?.toLocaleString()}
                                                    </td>
                                                    <td className={`${isModern ? 'px-4 py-2 text-right tabular-nums font-semibold text-foreground' : 'border border-slate-300 px-3 py-1.5 text-right tabular-nums'}`}>
                                                        {Number(item.net_qty)?.toLocaleString()}
                                                    </td>
                                                    <td className={`${isModern ? 'px-4 py-2 text-right tabular-nums font-bold text-indigo-700 dark:text-indigo-400' : 'border border-slate-300 px-3 py-1.5 text-right tabular-nums font-bold text-indigo-700'}`}>
                                                        ₹{Number(item.total_margin)?.toLocaleString()}
                                                    </td>
                                                    <td className={`${isModern ? 'px-4 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300' : 'border border-slate-300 px-3 py-1.5 text-right tabular-nums'}`}>
                                                        {Number(item.epi_qty)?.toLocaleString()}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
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