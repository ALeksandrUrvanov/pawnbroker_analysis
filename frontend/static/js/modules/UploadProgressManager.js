export class UploadProgressManager {
    constructor(elements) {
        this.progressContainer = elements.progressContainer;
        this.progressBar = elements.progressBar;
        this.progressText = elements.progressText;
        this.progressPercentage = elements.progressPercentage;
        this.analyzeBtn = elements.analyzeBtn;
        this.dropZone = elements.dropZone;
        this.fileSelectBtn = elements.fileSelectBtn;
    }

    show() {
        this.progressContainer?.classList.add('show');
    }

    hide() {
        this.progressContainer?.classList.remove('show');
    }

    updateProgress(percentage, phase, message = null) {
        if (!this.progressBar || !this.progressText || !this.progressPercentage) return;
        this.show();

        const pct = Math.round(percentage);
        this.progressBar.style.width = `${pct}%`;

        // Для queued всегда используем серверное сообщение (содержит позицию в очереди)
        const text = (message && (phase === 'queued' || message !== this.getPhaseText(phase)))
            ? message
            : this.getPhaseText(phase);
        this.progressText.textContent = text;
        this.progressPercentage.textContent = `${pct}%`;
        this.updateButtonText(text);
    }

    /** Обновляет только текст кнопки (не трогает спиннер, чтобы не было рывков). */
    updateButtonText(text) {
        const span = this.analyzeBtn?.querySelector('.btn-text');
        if (span) span.textContent = text;
    }

    getPhaseText(phase) {
        const map = {
            'upload': 'Загрузка файлов...',
            'merging': 'Объединение файлов...',
            'queued': 'Ожидание в очереди...',
            'video_conversion': 'Конвертация видео в аудио...',
            'diarization': 'Разбиваем на спикеров...',
            'transcription': 'Транскрибируем запись...',
            'step1': 'Извлекаем диалоги...',
            'step2': 'Анализируем диалоги...',
            'step3': 'Формируем отчет...',
            'analysis': 'Анализируем аудио...',
            'complete': 'Готово!',
        };
        return map[phase] || 'Обработка...';
    }

    updateUI(isUploading) {
        if (!this.analyzeBtn || !this.dropZone || !this.fileSelectBtn) return;
        isUploading ? this.setUploadingState() : this.setIdleState();
        this.dropZone.style.pointerEvents = isUploading ? 'none' : 'auto';
        this.fileSelectBtn.disabled = isUploading;
    }

    setUploadingState() {
        this.analyzeBtn.classList.add('btn-processing');
        this.analyzeBtn.disabled = true;
        // Структура spinner + текст: спиннер создаётся один раз, текст обновляется через .btn-text
        this.analyzeBtn.innerHTML = `
            <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true" style="color: white !important;"></span>
            <span class="btn-text">Загрузка файлов...</span>
        `;
    }

    setIdleState() {
        this.analyzeBtn.classList.remove('btn-processing');
        this.analyzeBtn.disabled = false;
        this.analyzeBtn.innerHTML = 'Начать анализ видео';
        this.analyzeBtn.removeAttribute('style');
    }

    reset() {
        this.hide();
        this.updateUI(false);
        if (this.progressBar) this.progressBar.style.width = '0%';
        if (this.progressText) this.progressText.textContent = '';
        if (this.progressPercentage) this.progressPercentage.textContent = '0%';
    }
}
