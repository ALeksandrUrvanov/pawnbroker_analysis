import { TopicsRenderer } from './TopicsRenderer.js';
import { PawnbrokerResultRenderer } from './PawnbrokerResultRenderer.js';

export class DiarizationViewer {
    constructor(elements) {
        this.resultsContainer = elements.resultsContainer;
        this.analysisResult = null;
        this.speakerRoles = {};
        this.onError = null;
        this.onProgress = null;
        console.log('🎬 DiarizationViewer инициализирован');
    }

    initialize() {
        this._setupEventListeners();
        console.log('🚀 DiarizationViewer готов к работе');
    }

    _setupEventListeners() {}

    async displayResults(analysisResult) {
        try {
            this.analysisResult = analysisResult;
            this._showResults();
            if (this.analysisResult?.transcript || this.analysisResult?.dialogues) {
                console.log('Рендерим результаты Pawnbroker анализа');
                PawnbrokerResultRenderer.render(this.analysisResult);
            }
        } catch (error) {
            console.error('❌ Ошибка отображения результатов:', error);
            const msg = error?.message || (typeof error === 'string' ? error : JSON.stringify(error)) || 'Неизвестная ошибка';
            this._showError('Ошибка отображения результатов: ' + msg);
        }
    }

    _showResults() {
        this.resultsContainer.classList.add('show');
        // Задержка нужна, чтобы CSS-анимация появления успела начаться до scroll
        setTimeout(() => this.resultsContainer.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    }

    _hideResults() { this.resultsContainer.classList.remove('show'); }

    clearResults() {
        this.analysisResult = null;
        this.speakerRoles = {};
        TopicsRenderer.clearTopics();
        this._hideResults();
    }

    _showError(message) { this.onError?.(message); }
    getAnalysisResult() { return this.analysisResult; }
}
