<?php

namespace App\Services\Nse;

use Illuminate\Support\Str;

class NseCsvParser
{
    /**
     * Parse the raw array of CSV strings into a structured array.
     */
    public function parse(array $rawData, string $type, string $segment): array
    {
        $segment = strtolower($segment);
        $parsedData = [];

        // Flatten any rows that might be separated by caret '^' (as per NSE Derivatives spec)
        $flattenedRows = [];
        foreach ($rawData as $rowString) {
            $rowString = trim((string) $rowString);
            if (empty($rowString)) {
                continue;
            }
            if (str_contains($rowString, '^')) {
                foreach (explode('^', $rowString) as $subRow) {
                    $subRow = trim($subRow);
                    if (!empty($subRow)) {
                        $flattenedRows[] = $subRow;
                    }
                }
            } else {
                $flattenedRows[] = $rowString;
            }
        }

        foreach ($flattenedRows as $rowString) {
            // Sometimes the CSV has a trailing comma, sometimes not.
            $fields = str_getcsv($rowString, ',');

            $parsedData[] = match ($type) {
                'cm' => $this->parseCmMargins($fields, $segment),
                'tm' => $this->parseTmMargins($fields, $segment),
                'cli' => $this->parseCliMargins($fields, $segment),
                'security' => $this->parseSecurityMargin($fields, $segment),
                'settlement' => $this->parseSettlementMargin($fields, $segment),
                default => $fields, // Fallback to raw fields if type is unknown
            };
        }

        return $parsedData;
    }

    private function parseCmMargins(array $fields, string $segment = 'cm'): array
    {
        if (in_array($segment, ['fo', 'cd', 'co'])) {
            return [
                'memCode' => $this->getVal($fields, 0),
                'cashCollateral' => $this->getFloat($fields, 1),
                'nonCashCollateral' => $this->getFloat($fields, 2),
                'effectiveDeposit' => $this->getFloat($fields, 4), // effeCollateral (D=A+C)
                'propMargin' => $this->getFloat($fields, 5),
                'tmMargin' => $this->getFloat($fields, 6), // tmExcessMargin
                'totalMargin' => $this->getFloat($fields, 7),
                'utilization' => $this->getFloat($fields, 9),
                'iniMargin' => $this->getFloat($fields, 10),
                'cobg' => $this->getFloat($fields, 11),
                'deliveryMargin' => $this->getFloat($fields, 12),
                'extrmeLossMargin' => $this->getFloat($fields, 13),
                'mtmLoss' => $this->getFloat($fields, 14),
            ];
        }

        return [
            'memCode' => $this->getVal($fields, 0),
            'cashCollateral' => $this->getFloat($fields, 1),
            'nonCashCollateral' => $this->getFloat($fields, 2),
            'effectiveDeposit' => $this->getFloat($fields, 3),
            'propMargin' => $this->getFloat($fields, 4),
            'tmMargin' => $this->getFloat($fields, 5),
            'totalMargin' => $this->getFloat($fields, 6),
            'utilization' => $this->getFloat($fields, 7),
            'mtmLoss' => $this->getFloat($fields, 8),
            'tradeMargin' => $this->getFloat($fields, 9),
            'icmtm' => $this->getFloat($fields, 10),
        ];
    }

    private function parseTmMargins(array $fields, string $segment): array
    {
        if ($segment === 'slb') {
            return [
                'tmCpCode' => $this->getVal($fields, 0),
                'tmCpName' => $this->getVal($fields, 1),
                'cashCollateral' => $this->getFloat($fields, 2),
                'nonCashCollateral' => $this->getFloat($fields, 3),
                'effectiveDeposit' => $this->getFloat($fields, 4),
                'propMargin' => $this->getFloat($fields, 5),
                'cliMargin' => $this->getFloat($fields, 6),
                'nonCashBenTM' => $this->getFloat($fields, 7),
                'totalMargin' => $this->getFloat($fields, 9),
                'utilization' => $this->getFloat($fields, 10),
                'firstLegMargin' => $this->getFloat($fields, 15),
                'reverseLegMargin' => $this->getFloat($fields, 16),
            ];
        }

        if (in_array($segment, ['fo', 'cd', 'co'])) {
            return [
                'tmCpCode' => $this->getVal($fields, 0),
                'tmCpName' => $this->getVal($fields, 1),
                'cashCollateral' => $this->getFloat($fields, 2),
                'nonCashCollateral' => $this->getFloat($fields, 3),
                'effectiveDeposit' => $this->getFloat($fields, 4),
                'propMargin' => $this->getFloat($fields, 5),
                'cliMargin' => $this->getFloat($fields, 6),
                'nonCashBenTM' => $this->getFloat($fields, 7),
                'nonCashBenCM' => $this->getFloat($fields, 8),
                'totalMargin' => $this->getFloat($fields, 9),
                'utilization' => $this->getFloat($fields, 10),
                'tmCpMargin' => $this->getFloat($fields, 11),
                'iumtm' => $this->getFloat($fields, 12),
                'iniMargin' => $this->getFloat($fields, 13),
                'cobg' => $this->getFloat($fields, 14),
                'deliveryMargin' => $this->getFloat($fields, 15),
                'extremeLossMargin' => $this->getFloat($fields, 16),
            ];
        }

        // CM segment
        $propMargin = $this->getFloat($fields, 5);
        $tradeMargin = $this->getFloat($fields, 14);
        $icmtm = $this->getFloat($fields, 13);
        $mtmLoss = $this->getFloat($fields, 12);

        // In CM segment, field 5 is often 0; the TM proprietary/trade margin is tradeMargin + icmtm + mtmLoss
        if ($propMargin == 0.0 && ($tradeMargin > 0 || $icmtm > 0 || $mtmLoss > 0)) {
            $propMargin = $tradeMargin + $icmtm + $mtmLoss;
        }

        return [
            'tmCpCode' => $this->getVal($fields, 0),
            'tmCpName' => $this->getVal($fields, 1),
            'cashCollateral' => $this->getFloat($fields, 2),
            'nonCashCollateral' => $this->getFloat($fields, 3),
            'effectiveDeposit' => $this->getFloat($fields, 4),
            'propMargin' => $propMargin,
            'cliMargin' => $this->getFloat($fields, 6),
            'nonCashBenTM' => $this->getFloat($fields, 7),
            'nonCashBenCM' => $this->getFloat($fields, 8),
            'totalMargin' => $this->getFloat($fields, 9),
            'utilization' => $this->getFloat($fields, 10),
            'tmCpMargin' => $this->getFloat($fields, 11),
            'mtmLoss' => $mtmLoss,
            'icmtm' => $icmtm,
            'tradeMargin' => $tradeMargin,
        ];
    }

    private function parseCliMargins(array $fields, string $segment): array
    {
        if ($segment === 'slb') {
            return [
                'memCode' => $this->getVal($fields, 0) ?: $this->getVal($fields, 2),
                'memName' => $this->getVal($fields, 1),
                'tmCode' => $this->getVal($fields, 2),
                'tmName' => $this->getVal($fields, 3),
                'cliCode' => $this->getVal($fields, 4),
                'cashCollateral' => $this->getFloat($fields, 5),
                'nonCashCollateral' => $this->getFloat($fields, 6),
                'marginOnFirstLeg' => $this->getFloat($fields, 10),
                'marginOnReverseLeg' => $this->getFloat($fields, 11),
                'totalMargin' => $this->getFloat($fields, 12),
                'cliMargin' => $this->getFloat($fields, 13),
                'cliExcessNoncash' => $this->getFloat($fields, 14),
                'eligibleNonCash' => $this->getFloat($fields, 15),
            ];
        }

        if (in_array($segment, ['fo', 'cd', 'co'])) {
            return [
                'cmCode' => $this->getVal($fields, 0),
                'cmName' => $this->getVal($fields, 1),
                'tmCode' => $this->getVal($fields, 2),
                'tmName' => $this->getVal($fields, 3),
                'cliCode' => $this->getVal($fields, 4),
                'cashCollateral' => $this->getFloat($fields, 5),
                'nonCashCollateral' => $this->getFloat($fields, 6),
                'iniMargins' => $this->getFloat($fields, 7),
                'cobg' => $this->getFloat($fields, 8),
                'delMargin' => $this->getFloat($fields, 9),
                'extremeLossMargin' => $this->getFloat($fields, 10),
                'totalMargins' => $this->getFloat($fields, 11),
                'mtmPL' => $this->getFloat($fields, 12),
                'cliExcessMargins' => $this->getFloat($fields, 13),
                'cliExcessNoncash' => $this->getFloat($fields, 14),
                'eligibleNoncash' => $this->getFloat($fields, 15),
            ];
        }

        // CM segment
        return [
            'memCode' => $this->getVal($fields, 0),
            'memName' => $this->getVal($fields, 1),
            'tmCode' => $this->getVal($fields, 2),
            'tmName' => $this->getVal($fields, 3),
            'cliCode' => $this->getVal($fields, 4),
            'cashCollateral' => $this->getFloat($fields, 5),
            'nonCashCollateral' => $this->getFloat($fields, 6),
            'mtmLoss' => $this->getFloat($fields, 7),
            'tradeMargin' => $this->getFloat($fields, 8),
            'icmtm' => $this->getFloat($fields, 9),
            'marginOnReverseLeg' => $this->getFloat($fields, 11), // As per doc (index 11)
            'totalMargin' => $this->getFloat($fields, 12),
            'cliMargin' => $this->getFloat($fields, 13),
            'cliExcessNoncash' => $this->getFloat($fields, 14),
            'eligibleNonCash' => $this->getFloat($fields, 15),
        ];
    }

    private function parseSecurityMargin(array $fields, string $segment): array
    {
        if ($segment === 'slb') {
            return [
                'tmCpCode' => $this->getVal($fields, 0),
                'settlementTypNo' => $this->getVal($fields, 1),
                'cliCode' => $this->getVal($fields, 2),
                'symbSer' => $this->getVal($fields, 3),
                'totalMargin' => $this->getFloat($fields, 4),
                'buyQty' => $this->getFloat($fields, 7),
                'buyMargin' => $this->getFloat($fields, 8),
                'sellQty' => $this->getFloat($fields, 10),
                'sellMargin' => $this->getFloat($fields, 12),
                'obligation' => $this->getFloat($fields, 13),
                'lendFee' => $this->getFloat($fields, 14),
                'epiQty' => $this->getFloat($fields, 16),
            ];
        }

        // CM segment - Bulk report format (15 columns):
        // TM Code,Stt. Type & No.,Client Code,Security,Total Margin,Net Qty,Net Val,Buy Qty,ICMTM,Sell Qty,Buy Val,Sell Val,EPI Qty,EPI Funds,EOD MTM Profit / Loss
        if (count($fields) === 15) {
            return [
                'tmCpCode' => $this->getVal($fields, 0),
                'settlementTypNo' => $this->getVal($fields, 1),
                'cliCode' => $this->getVal($fields, 2),
                'symbSer' => $this->getVal($fields, 3),
                'totalMargin' => $this->getFloat($fields, 4),
                'netQty' => $this->getFloat($fields, 5),
                'netVal' => $this->getFloat($fields, 6),
                'buyQty' => $this->getFloat($fields, 7),
                'icmtm' => $this->getFloat($fields, 8),
                'sellQty' => $this->getFloat($fields, 9),
                'buyValue' => $this->getFloat($fields, 10),
                'sellValue' => $this->getFloat($fields, 11),
                'epiQty' => $this->getFloat($fields, 12),
                'epiFunds' => $this->getFloat($fields, 13),
                'eodMTM' => $this->getFloat($fields, 14),
            ];
        }

        // CM segment - Standard API format
        return [
            'tmCpCode' => $this->getVal($fields, 0),
            'settlementTypNo' => $this->getVal($fields, 1),
            'cliCode' => $this->getVal($fields, 2),
            'symbSer' => $this->getVal($fields, 3),
            'totalMargin' => $this->getFloat($fields, 4),
            'netQty' => $this->getFloat($fields, 5),
            'netVal' => $this->getFloat($fields, 6),
            'buyQty' => $this->getFloat($fields, 7),
            'buyValue' => $this->getFloat($fields, 9),
            'sellQty' => $this->getFloat($fields, 10),
            'sellValue' => $this->getFloat($fields, 11),
            'icmtm' => $this->getFloat($fields, 15),
            'epiQty' => $this->getFloat($fields, 16),
            'epiFunds' => $this->getFloat($fields, 17),
            'eodMTM' => $this->getFloat($fields, 18),
        ];
    }

    private function parseSettlementMargin(array $fields, string $segment): array
    {
        if ($segment === 'slb') {
            return [
                'tmCpCode' => $this->getVal($fields, 0),
                'cliCode' => $this->getVal($fields, 1),
                'settlementTypNo' => $this->getVal($fields, 2),
                'buyMargin' => $this->getFloat($fields, 6),
                'sellMargin' => $this->getFloat($fields, 7),
                'lendFee' => $this->getFloat($fields, 8),
                'totalMargins' => $this->getFloat($fields, 9),
            ];
        }

        // CM segment - Bulk report format (7 columns):
        // TM Code,Stt. Type & No.,Client Code,Total Margin,Upfront Margin,ICMTM,EOD MTM Profit / Loss
        if (count($fields) === 7) {
            return [
                'tmCpCode' => $this->getVal($fields, 0),
                'settlementTypNo' => $this->getVal($fields, 1),
                'cliCode' => $this->getVal($fields, 2),
                'totalMargins' => $this->getFloat($fields, 3),
                'upfrontMargin' => $this->getFloat($fields, 4),
                'icmtm' => $this->getFloat($fields, 5),
                'mtmLoss' => $this->getFloat($fields, 6),
            ];
        }

        // CM segment - Standard API format
        return [
            'tmCpCode' => $this->getVal($fields, 0),
            'cliCode' => $this->getVal($fields, 1),
            'settlementTypNo' => $this->getVal($fields, 2),
            'upfrontMargin' => $this->getFloat($fields, 3),
            'icmtm' => $this->getFloat($fields, 4),
            'mtmLoss' => $this->getFloat($fields, 5),
            'totalMargins' => $this->getFloat($fields, 9),
        ];
    }

    /**
     * Safely get a string value from an array index.
     */
    private function getVal(array $fields, int $index): string
    {
        return isset($fields[$index]) ? trim($fields[$index]) : '';
    }

    /**
     * Safely get a float value from an array index.
     */
    private function getFloat(array $fields, int $index): float
    {
        $val = $this->getVal($fields, $index);
        return is_numeric($val) ? (float) $val : 0.0;
    }
}
