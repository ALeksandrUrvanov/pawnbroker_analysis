import { APIService } from './APIService.js';
import { FileValidator } from './FileValidator.js';
import { DragDropHandler } from './DragDropHandler.js';
import { UploadProgressManager } from './UploadProgressManager.js';

/** Координирует выбор, валидацию и отправку файлов на анализ. */
export class FileUploader {
    static STORAGE_KEY = 'conferenceAnalysisActive';
    static ANALYSIS_TIMEOUT_MINUTES = 15;

    constructor(elements) {
        this.dropZone = elements.dropZone;
        this.fileInput = elements.fileInput;
        this.fileSelectBtn = elements.fileSelectBtn;
        this.analyzeBtn = elements.analyzeBtn;
        this.filesListContainer = document.getElementById('files-list-container');
        this.filesList = document.getElementById('files-list');
        this.filesCountText = document.getElementById('files-count-text');
        this.filesTotalSize = document.getElementById('files-total-size');
        this.filesTotalDuration = document.getElementById('files-total-duration');

        this.selectedFiles = [];
        this.isUploading = false;
        this.sortableInstance = null;

        this.onUploadComplete = null;
        this.onUploadProgress = null;
        this.onError = null;

        this.dragDropHandler = new DragDropHandler(this.dropZone, (files) => this._processFiles(files));
        this.progressManager = new UploadProgressManager({
            progressContainer: elements.progressContainer,
            progressBar: elements.progressBar,
            progressText: elements.progressText,
            progressPercentage: elements.progressPercentage,
            analyzeBtn: this.analyzeBtn,
            dropZone: this.dropZone,
            fileSelectBtn: this.fileSelectBtn,
        });

        console.log('📁 FileUploader инициализирован');
    }

    initialize() {
        this._setupEventListeners();
        this._resetState();
        this._checkPendingAnalysis();
        console.log('FileUploader ready');
    }

    /** Если остался незавершённый анализ после перезагрузки — предлагает его отменить. */
    _checkPendingAnalysis() {
        const startTime = localStorage.getItem(FileUploader.STORAGE_KEY);
        if (!startTime) return;
        const minutesAgo = (Date.now() - parseInt(startTime)) / 60000;
        if (minutesAgo < FileUploader.ANALYSIS_TIMEOUT_MINUTES) {
            const msg = `Предыдущий анализ был запущен ${Math.floor(minutesAgo)} мин. назад.\n\nОтменить ожидание результата?`;
            if (confirm(msg)) localStorage.removeItem(FileUploader.STORAGE_KEY);
        } else {
            localStorage.removeItem(FileUploader.STORAGE_KEY);
        }
    }

    _setAnalysisActive() { localStorage.setItem(FileUploader.STORAGE_KEY, Date.now().toString()); }
    _clearAnalysisActive() { localStorage.removeItem(FileUploader.STORAGE_KEY); }

    _setupEventListeners() {
        this.fileSelectBtn?.addEventListener('click', () => this.fileInput?.click());
        this.fileInput?.addEventListener('change', (e) => this._handleFileSelect(e));
        this.analyzeBtn?.addEventListener('click', () => this._handleAnalyzeClick());
    }

    _handleFileSelect(e) {
        const files = Array.from(e.target.files);
        if (files.length > 0) this._processFiles(files);
    }

    async _processFiles(files) {
        try {
            console.log('📁 Обработка файлов:', files.length);
            for (const file of files) {
                // Пропускаем дубликаты (по имени + размеру)
                if (!this.selectedFiles.some(f => f.name === file.name && f.size === file.size)) {
                    this.selectedFiles.push(file);
                }
            }
            FileValidator.validateFiles(this.selectedFiles);
            await this._updateFilesList();
        } catch (error) {
            console.error('❌ Ошибка обработки файлов:', error);
            this._showError(error.message);
        }
    }

    async _updateFilesList() {
        if (!this.filesListContainer || !this.filesList) return;
        this.filesListContainer.classList.add('show');

        const totalSize = this.selectedFiles.reduce((s, f) => s + f.size, 0);
        const count = this.selectedFiles.length;

        if (this.filesCountText) {
            this.filesCountText.textContent = count === 1 ? '1 файл выбран' : `${count} файла выбрано`;
        }
        if (this.filesTotalSize) {
            this.filesTotalSize.innerHTML = `<i class="fas fa-weight-hanging me-1"></i>${FileValidator.formatFileSize(totalSize)}`;
            this.filesTotalSize.className = totalSize > FileValidator.MAX_FILE_SIZE ? 'text-danger' : '';
        }

        this.filesList.innerHTML = '';
        this.selectedFiles.forEach((file, i) => this.filesList.appendChild(this._createFileItem(file, i)));

        // Удаление файла через делегирование (заблокировано во время анализа)
        this.filesList.onclick = (e) => {
            if (this.isUploading) return;
            const btn = e.target.closest('.file-item-remove');
            if (btn) {
                const index = parseInt(btn.closest('.file-item').dataset.index);
                this._removeFile(index);
            }
        };

        this._initSortable();
        if (this.analyzeBtn) this.analyzeBtn.disabled = count === 0;
    }

    _createFileItem(file, index) {
        const el = document.createElement('div');
        el.className = 'file-item';
        el.dataset.index = index;
        el.innerHTML = `
            <i class="fas fa-grip-vertical file-drag-handle"></i>
            <div class="file-item-order">${index + 1}</div>
            <div class="file-item-info">
                <div class="file-item-name">${file.name}</div>
                <div class="file-item-meta">${FileValidator.formatFileSize(file.size)}</div>
            </div>
            <button type="button" class="file-item-remove"><i class="fas fa-times"></i></button>
        `;
        return el;
    }

    async _removeFile(index) {
        this.selectedFiles.splice(index, 1);
        await this._updateFilesList();
    }

    _updateFilesOrder() {
        this.filesList.querySelectorAll('.file-item').forEach((item, i) => {
            const order = item.querySelector('.file-item-order');
            if (order) order.textContent = i + 1;
            item.dataset.index = i;
        });
    }

    _initSortable() {
        this.sortableInstance?.destroy();
        if (typeof Sortable === 'undefined') { console.warn('SortableJS не загружен'); return; }
        this.sortableInstance = Sortable.create(this.filesList, {
            animation: 150,
            handle: '.file-drag-handle',
            ghostClass: 'sortable-ghost',
            dragClass: 'sortable-drag',
            disabled: this.isUploading,
            onEnd: (evt) => {
                const moved = this.selectedFiles.splice(evt.oldIndex, 1)[0];
                this.selectedFiles.splice(evt.newIndex, 0, moved);
                this._updateFilesOrder();
            },
        });
    }

    /** Получает суммарную длительность в фоне — только для отображения, не блокирует анализ. */
    async _fetchTotalDuration() {
        if (!this.selectedFiles?.length) {
            if (this.filesTotalDuration) this.filesTotalDuration.innerHTML = '<i class="fas fa-clock me-1"></i>-';
            return;
        }
        try {
            if (this.filesTotalDuration) this.filesTotalDuration.innerHTML = '<i class="fas fa-clock me-1"></i>-';
            const formData = new FormData();
            for (const f of this.selectedFiles) formData.append('files', f);
            const data = await (await fetch('/api/get-video-info', { method: 'POST', body: formData })).json();
            if (data.success && data.duration && this.filesTotalDuration) {
                this.filesTotalDuration.innerHTML = `<i class="fas fa-clock me-1"></i>${FileValidator.formatDuration(data.duration)}`;
            }
        } catch (e) {
            console.warn('⚠️ Ошибка получения длительности:', e);
        }
    }

    async _handleAnalyzeClick() {
        if (!this.selectedFiles?.length || this.isUploading) return;

        const pending = localStorage.getItem(FileUploader.STORAGE_KEY);
        if (pending) {
            const mins = (Date.now() - parseInt(pending)) / 60000;
            if (mins < FileUploader.ANALYSIS_TIMEOUT_MINUTES) {
                const ok = confirm(`Анализ выполняется (${Math.floor(mins)} мин. назад).\n\nОтменить и начать новый?`);
                if (!ok) return;
                localStorage.removeItem(FileUploader.STORAGE_KEY);
            }
        }

        try {
            this.isUploading = true;
            this.sortableInstance?.option('disabled', true);
            this._setAnalysisActive();
            this.progressManager.updateUI(true);
            this.progressManager.show();

            // Длительность считаем параллельно, не блокируем основной процесс
            this._fetchTotalDuration().catch(e => console.warn('⚠️ Фоновый подсчёт длительности:', e));

            const result = await APIService.analyzeCall(
                this.selectedFiles,
                (pct, phase, msg) => this._handleUploadProgress(pct, phase, msg),
            );

            this.isUploading = false;
            this.sortableInstance?.option('disabled', false);
            this._clearAnalysisActive();
            this.progressManager.updateUI(false);
            this.progressManager.hide();
            this.onUploadComplete?.(result);
        } catch (error) {
            this.isUploading = false;
            this.sortableInstance?.option('disabled', false);
            this._clearAnalysisActive();
            this.progressManager.updateUI(false);
            this.progressManager.hide();
            this._showError(error.message);
        }
    }

    _handleUploadProgress(percentage, phase, message = null) {
        this.progressManager.updateProgress(percentage, phase, message);
        this.onUploadProgress?.(percentage, phase, message);
    }

    _showError(message) { this.onError?.(message); }

    _resetState() {
        if (!this.filesListContainer || !this.analyzeBtn || !this.fileInput) return;
        this.selectedFiles = [];
        this.totalDuration = null;
        this.isUploading = false;
        this.filesListContainer.classList.remove('show');
        this.analyzeBtn.disabled = true;
        this.fileInput.value = '';
        if (this.filesList) this.filesList.innerHTML = '';
        if (this.filesCountText) this.filesCountText.textContent = 'Файлы не выбраны';
        if (this.filesTotalSize) this.filesTotalSize.innerHTML = '<i class="fas fa-weight-hanging me-1"></i>0 MB';
        if (this.filesTotalDuration) this.filesTotalDuration.innerHTML = '<i class="fas fa-clock me-1"></i>-';
        this.dragDropHandler.reset();
        this.progressManager.reset();
    }

    clearFile() { this._resetState(); }
    getSelectedFiles() { return this.selectedFiles; }
    isFileUploading() { return this.isUploading; }
}
