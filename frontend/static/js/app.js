import { FileUploader } from './modules/FileUploader.js';
import { DiarizationViewer } from './modules/DiarizationViewer.js';
import { PawnbrokerResultRenderer } from './modules/PawnbrokerResultRenderer.js';

class CallAnalyzer {
    constructor() {
        // Компоненты
        this.fileUploader = null;
        this.diarizationViewer = null;
        
        // Состояние
        this.isInitialized = false;
    }

    /**
     * Инициализация приложения
     */
    async initializeApplication() {
        try {
            // Получаем все DOM элементы
            const elements = this._getDOMElements();
            
            // Проверяем наличие всех элементов
            this._validateElements(elements);
            
            // Инициализируем компоненты
            this._initializeComponents(elements);
            
            // Настраиваем обработчики событий
            this._setupEventListeners();
            
            // Устанавливаем флаг инициализации
            this.isInitialized = true;
        } catch (error) {
            // Критические ошибки инициализации
            throw error;
        }
    }

    /**
     * Получает все необходимые DOM элементы
     */
    _getDOMElements() {
        return {
            // Загрузка файлов
            dropZone: document.getElementById('drop-zone'),
            fileInput: document.getElementById('file-input'),
            fileSelectBtn: document.getElementById('file-select-btn'),
            progressContainer: document.getElementById('progress-container'),
            progressBar: document.getElementById('progress-bar'),
            progressText: document.getElementById('progress-text'),
            progressPercentage: document.getElementById('progress-percentage'),
            analyzeBtn: document.getElementById('analyze-btn'),
            
            // Результаты анализа
            resultsContainer: document.getElementById('results-container'),
            topicsGrid: document.getElementById('topics-grid'),
            topicsSection: document.getElementById('topics-section'),
        };
    }

    /**
     * Валидирует наличие DOM элементов
     */
    _validateElements(elements) {
        const missingElements = [];
        
        // Критически важные элементы (без них приложение не работает)
        const criticalElements = [
            'dropZone', 'fileInput', 'fileSelectBtn', 'analyzeBtn',
            'resultsContainer'
        ];
        
        criticalElements.forEach(key => {
            if (!elements[key]) {
                missingElements.push(key);
            }
        });
        
        if (missingElements.length > 0) {
            throw new Error(`Отсутствуют критически важные DOM элементы: ${missingElements.join(', ')}`);
        }
    }

    /**
     * Инициализирует все компоненты
     */
    _initializeComponents(elements) {
        // Загрузчик файлов
        this.fileUploader = new FileUploader({
            dropZone: elements.dropZone,
            fileInput: elements.fileInput,
            fileSelectBtn: elements.fileSelectBtn,
            progressContainer: elements.progressContainer,
            progressBar: elements.progressBar,
            progressText: elements.progressText,
            progressPercentage: elements.progressPercentage,
            analyzeBtn: elements.analyzeBtn
        });
        
        // Просмотрщик диаризации
        this.diarizationViewer = new DiarizationViewer({
            resultsContainer: elements.resultsContainer,
            topicsGrid: elements.topicsGrid,
            topicsSection: elements.topicsSection
        });
        
        // Инициализируем компоненты
        this.fileUploader.initialize();
        this.diarizationViewer.initialize();
    }

    /**
     * Настраивает обработчики событий
     */
    _setupEventListeners() {
        if (this.fileUploader) {
            
            this.fileUploader.onUploadComplete = (result) => {
                this._handleAnalysisComplete(result);
            };
        }
        
        // Глобальные события
        window.addEventListener('beforeunload', (event) => this._handleBeforeUnload(event));
    }

    /**
     * Обрабатывает завершение анализа
     */
    _handleAnalysisComplete(result) {
        if (this.diarizationViewer) {
            this.diarizationViewer.displayResults(result);
        }
    }

    /**
     * Обработчик перед закрытием страницы
     */
    _handleBeforeUnload(event) {
        if (this.fileUploader && this.fileUploader.isFileUploading()) {
            event.preventDefault();
            event.returnValue = 'Идет загрузка файла. Вы уверены, что хотите покинуть страницу?';
            return event.returnValue;
        }
    }

    /**
     * Получает статус инициализации
     */
    getInitializationStatus() {
        return this.isInitialized;
    }
}

// Инициализируем приложение когда DOM загружен
document.addEventListener('DOMContentLoaded', async () => {
    const app = new CallAnalyzer();
    
    try {
        await app.initializeApplication();
        
        // Делаем PawnbrokerResultRenderer доступным глобально для onclick обработчиков
        window.PawnbrokerResultRenderer = PawnbrokerResultRenderer;
        
    } catch (error) {
        // Простое уведомление об ошибке
        alert('Ошибка инициализации приложения: ' + error.message);
    }
}); 