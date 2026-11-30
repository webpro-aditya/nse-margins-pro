import { useCallback, useEffect, useRef, useState } from 'react';
import { router, usePage } from '@inertiajs/react';
import { formatClientError } from '@/lib/utils';
import { PageProps } from '@/types';

export interface ExtranetSyncResult {
    status: 'ok' | 'in_progress' | 'error';
    created: number;
    updated: number;
    deleted: number;
    hasChanges: boolean;
    message: string;
    lastSynced: string;
}

interface UseExtranetSyncOptions {
    scope: string;
    segment: string;
    folder: string;
    autoSync?: boolean;
}

export function useExtranetSync({
    scope,
    segment,
    folder,
    autoSync = true,
}: UseExtranetSyncOptions) {
    const { appDebug } = usePage<PageProps>().props;
    const isDebug = Boolean(appDebug);
    const [isSyncing, setIsSyncing] = useState(false);
    const [syncResult, setSyncResult] = useState<ExtranetSyncResult | null>(null);
    const [syncError, setSyncError] = useState<string | null>(null);

    const requestSeqRef = useRef(0);
    const mountedRef = useRef(true);
    const inFlightRef = useRef(false);
    const lastAutoKeyRef = useRef<string | null>(null);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const getCsrfToken = () =>
        document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';

    const triggerSync = useCallback(async () => {
        if (inFlightRef.current) {
            return;
        }

        inFlightRef.current = true;
        const seq = ++requestSeqRef.current;
        setIsSyncing(true);
        setSyncError(null);

        try {
            const response = await fetch('/api/extranet/sync', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': getCsrfToken(),
                },
                body: JSON.stringify({ scope, segment, folder }),
            });

            const data = (await response.json()) as ExtranetSyncResult;

            if (!mountedRef.current || requestSeqRef.current !== seq) {
                return;
            }

            if (!response.ok || data.status === 'error') {
                setSyncError(
                    formatClientError(
                        'Extranet sync failed. Please try again later.',
                        data.message,
                        isDebug
                    )
                );
                setSyncResult(null);
                return;
            }

            setSyncResult(data);

            if (data.status === 'ok') {
                router.reload({
                    only: ['contents', 'syncMeta'],
                });
            }
        } catch (err) {
            if (mountedRef.current && requestSeqRef.current === seq) {
                setSyncError(
                    formatClientError(
                        'Extranet sync failed. Please try again later.',
                        err,
                        isDebug
                    )
                );
            }
        } finally {
            inFlightRef.current = false;
            if (mountedRef.current && requestSeqRef.current === seq) {
                setIsSyncing(false);
            }
        }
    }, [scope, segment, folder, isDebug]);

    useEffect(() => {
        setSyncResult(null);
        setSyncError(null);

        const autoKey = `${scope}:${segment}:${folder}`;
        if (autoSync && lastAutoKeyRef.current !== autoKey) {
            lastAutoKeyRef.current = autoKey;
            void triggerSync();
        }
    }, [autoSync, scope, segment, folder, triggerSync]);

    return {
        isSyncing,
        syncResult,
        syncError,
        triggerSync,
    };
}
