export class APIService {
    static POLLING_INTERVAL = 2000; // мс

    static generateRequestId() {
        return 'req_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    static async getStatus(requestId) {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 3000);
        try {
            const r = await fetch(`/api/status/${requestId}?_t=${Date.now()}`, { signal: ctrl.signal, cache: 'no-store' });
            clearTimeout(tid);
            if (r.ok) return await r.json();
        } catch (e) {
            if (e.name !== 'AbortError') console.warn('Ошибка получения статуса:', e);
        }
        return null;
    }

    /** Отправляет файлы на /api/analyze-audio, polling статуса через onProgress. */
    static async analyzeCall(files, onProgress = null) {
        const requestId = this.generateRequestId();
        let pollingHandle = null;

        const stopPolling = () => {
            if (!pollingHandle) return;
            pollingHandle.stop ? pollingHandle.stop() : clearTimeout(pollingHandle);
            pollingHandle = null;
        };

        try {
            const formData = new FormData();
            const arr = Array.isArray(files) ? files : [files];
            for (const f of arr) formData.append('files', f);
            formData.append('request_id', requestId);

            return new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                const hasVideo = arr.some(f => f.name && /\.(avi|mp4)$/i.test(f.name));

                if (onProgress) {
                    const uploadText = arr.length > 1 ? 'Загрузка файлов...' : 'Загрузка файла...';
                    xhr.upload.addEventListener('progress', (e) => {
                        if (e.lengthComputable) onProgress(Math.round(e.loaded / e.total * 100), 'upload', uploadText);
                    });

                    xhr.upload.addEventListener('load', () => {
                        if (hasVideo) {
                            // Показываем промежуточный статус до первого polling-ответа
                            arr.length > 1
                                ? onProgress(0, 'merging', 'Объединение файлов...')
                                : onProgress(5, 'video_conversion', 'Конвертация видео в аудио...');
                        }

                        let stopped = false;
                        const poll = async () => {
                            if (stopped) return;
                            try {
                                const s = await APIService.getStatus(requestId);
                                if (s && s.status !== 'unknown') onProgress(s.progress, s.status, s.message);
                            } catch (_) {}
                            if (!stopped) pollingHandle = setTimeout(poll, APIService.POLLING_INTERVAL);
                        };
                        pollingHandle = { stop: () => { stopped = true; } };
                        poll();
                    });
                }

                xhr.addEventListener('readystatechange', () => {
                    if (xhr.readyState !== XMLHttpRequest.DONE) return;
                    stopPolling();
                    if (xhr.status === 200) {
                        try {
                            const r = JSON.parse(xhr.responseText);
                            if (r.success) {
                                onProgress?.(100, 'complete', 'Готово!');
                                resolve(r);
                            } else {
                                reject(new Error(r.message || 'Ошибка анализа'));
                            }
                        } catch { reject(new Error('Ошибка парсинга ответа')); }
                    } else {
                        try {
                            const e = JSON.parse(xhr.responseText);
                            reject(new Error(e.detail || e.message || `HTTP ${xhr.status}`));
                        } catch { reject(new Error(`HTTP ${xhr.status}`)); }
                    }
                });

                xhr.addEventListener('error', () => { stopPolling(); reject(new Error('Ошибка сети')); });
                xhr.open('POST', '/api/analyze-audio');
                xhr.send(formData);
            });
        } catch (error) {
            stopPolling();
            throw new Error('Ошибка анализа: ' + error.message);
        }
    }

    static formatDuration(seconds) {
        if (!seconds || seconds < 0) return '0 сек';
        const t = Math.round(seconds);
        const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
        if (h > 0) return `${h} ч ${m} мин ${s} сек`;
        if (m > 0) return `${m} мин ${s} сек`;
        return `${s} сек`;
    }
}
