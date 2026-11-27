import { useCallback, useEffect, useRef, useState } from 'react';
import { router } from '@inertiajs/react';

interface UseMarginRefreshOptions {
    segment: string;
    refreshType: string;
    tabKey?: string;
    reloadOnly: string[];
    onReloadSuccess: (page: any) => void;
    onError?: (error: unknown) => void;
    intervalMs?: number;
}

/**
 * Coordinates margin data refreshes:
 * - Immediately triggers a refresh when the user switches tabs/views.
 * - Polls in the background every `intervalMs` (default 30s) while the tab is visible.
 * - Exposes `handleRefresh` for manual refresh buttons.
 */
export function useMarginRefresh({
    segment,
    refreshType,
    tabKey,
    reloadOnly,
    onReloadSuccess,
    onError,
    intervalMs = 30000,
}: UseMarginRefreshOptions) {
    const [isRefreshing, setIsRefreshing] = useState(false);

    const isMountedRef = useRef(true);
    const isRefreshingRef = useRef(false);
    const requestIdRef = useRef(0);
    const abortControllerRef = useRef<AbortController | null>(null);
    const prevTabKeyRef = useRef(tabKey);
    const prevSegmentRef = useRef(segment);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    // Keep latest callbacks/props in refs so interval timers don't restart unnecessarily
    const reloadOnlyRef = useRef(reloadOnly);
    const onReloadSuccessRef = useRef(onReloadSuccess);
    const onErrorRef = useRef(onError);
    reloadOnlyRef.current = reloadOnly;
    onReloadSuccessRef.current = onReloadSuccess;
    onErrorRef.current = onError;

    const updateRefreshing = useCallback((next: boolean) => {
        isRefreshingRef.current = next;
        setIsRefreshing(next);
    }, []);

    const triggerRefresh = useCallback(
        async (showLoading: boolean) => {
            const currentRequestId = ++requestIdRef.current;

            if (showLoading) {
                abortControllerRef.current?.abort();
                updateRefreshing(true);
            }

            const controller = new AbortController();
            if (showLoading) {
                abortControllerRef.current = controller;
            }

            try {
                await fetch('/api/margins/refresh', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        'X-CSRF-TOKEN':
                            document
                                .querySelector('meta[name="csrf-token"]')
                                ?.getAttribute('content') || '',
                    },
                    body: JSON.stringify({
                        type: refreshType,
                        segment,
                    }),
                    signal: controller.signal,
                });

                if (!isMountedRef.current || (showLoading && requestIdRef.current !== currentRequestId)) {
                    return;
                }

                router.reload({
                    only: reloadOnlyRef.current,
                    onSuccess: (page: any) => {
                        if (!showLoading || requestIdRef.current === currentRequestId) {
                            onReloadSuccessRef.current(page);
                        }
                    },
                    onFinish: () => {
                        if (showLoading && requestIdRef.current === currentRequestId) {
                            updateRefreshing(false);
                        }
                    },
                });
            } catch (err: any) {
                if (err?.name === 'AbortError') {
                    return;
                }

                if (showLoading) {
                    if (requestIdRef.current === currentRequestId) {
                        updateRefreshing(false);
                    }
                    onErrorRef.current?.(err);
                } else {
                    console.debug(`Background margin poll check (${segment}):`, err);
                }
            }
        },
        [refreshType, segment, updateRefreshing]
    );

    useEffect(() => {
        const tabChanged =
            prevTabKeyRef.current !== tabKey || prevSegmentRef.current !== segment;

        if (tabChanged) {
            prevTabKeyRef.current = tabKey;
            prevSegmentRef.current = segment;
            triggerRefresh(true);
        }

        const intervalId = setInterval(() => {
            if (document.visibilityState === 'visible' && !isRefreshingRef.current) {
                triggerRefresh(false);
            }
        }, intervalMs);

        return () => {
            clearInterval(intervalId);
            abortControllerRef.current?.abort();
        };
    }, [segment, tabKey, intervalMs, triggerRefresh]);

    const handleRefresh = useCallback(() => {
        return triggerRefresh(true);
    }, [triggerRefresh]);

    return {
        isRefreshing,
        setIsRefreshing: updateRefreshing,
        handleRefresh,
    };
}
