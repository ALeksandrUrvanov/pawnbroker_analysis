/**
 * Модуль для отображения анализа совещаний
 */
import { APIService } from './APIService.js';

export class GPTAnalysisRenderer {
    static processingTime = 0;
    static analysisError = null;

    /**
     * Показывает анализ совещания
     */
    static showConferenceAnalysis(analysis) {

        const { transcript, protocol, gpt_stats, processing_time, error } = analysis;

        // Устанавливаем время обработки
        this.processingTime = processing_time || 0;
        this.analysisError = error || null;

        // Создаем контейнер для стенограммы (готовая расшифровка)
        this._createTranscriptBlock(transcript);

        // Создаем контейнер для протокола (от LLM)
        this._createProtocolBlock(protocol, gpt_stats);

    }

    /**
     * Показывает результаты в режиме отладки (без GPT)
     */
    static showDebugAnalysis(debugResult) {
        console.log('🔧 GPTAnalysisRenderer: показываем результаты отладки');

        // Устанавливаем время обработки
        this.processingTime = 0;

        // Создаем контейнер для результатов отладки
        this._createDebugBlock(debugResult);
    }
    
    
    /**
     * Создает блок отладки (без GPT анализа)
     */
    static _createDebugBlock(debugResult) {
        // Очищаем предыдущие результаты
        this.clearGPTAnalysis();

        // Создаем контейнер для результатов отладки
        const container = document.createElement('div');
        container.className = 'gpt-analysis-container debug-mode';
        container.innerHTML = `
            <div class="alert alert-info" role="alert">
                <h5 class="alert-heading">🔧 Режим отладки</h5>
                <p>LLM анализ отключен. Показаны результаты диаризации и транскрибации.</p>
                <hr>
                <p class="mb-0">Для включения полного анализа установите <code>LLM_ANALYSIS_ENABLED=true</code></p>
            </div>

            <div class="debug-results">
                <h4>📊 Статистика обработки</h4>
                <div class="stats-grid">
                    ${debugResult.stats ? `
                        <div class="stat-item">
                            <strong>Сегментов речи:</strong> ${debugResult.stats.final_segments_count || 0}
                        </div>
                        <div class="stat-item">
                            <strong>Спикеров обнаружено:</strong> ${debugResult.stats.detected_speakers || 0}
                        </div>
                        <div class="stat-item">
                            <strong>Общая длительность:</strong> ${Math.round((debugResult.stats.total_duration || 0) / 60 * 100) / 100} мин
                        </div>
                    ` : '<p>Статистика недоступна</p>'}
                </div>
            </div>

            <div class="debug-transcript">
                <h4>📝 Расшифровка диалога</h4>
                <div class="transcript-content">
                    ${debugResult.dialogue && debugResult.dialogue.length > 0 ?
                        debugResult.dialogue.map(segment => `
                            <div class="transcript-segment">
                                <span class="timestamp">[${String(Math.floor(segment.start/60)).padStart(2,'0')}:${String(Math.floor(segment.start%60)).padStart(2,'0')} - ${String(Math.floor(segment.end/60)).padStart(2,'0')}:${String(Math.floor(segment.end%60)).padStart(2,'0')}]</span>
                                <span class="speaker">Спикер ${segment.speaker}:</span>
                                <span class="text">${segment.text || '(без текста)'}</span>
                            </div>
                        `).join('') :
                        '<p>Расшифровка недоступна</p>'
                    }
                </div>
            </div>
        `;

        // Добавляем в DOM
        const resultsContainer = document.querySelector('.results-container .gpt-analysis-section') ||
                                document.querySelector('.results-container');

        if (resultsContainer) {
            // Создаем секцию если не существует
            let gptSection = resultsContainer.querySelector('.gpt-analysis-section');
            if (!gptSection) {
                gptSection = document.createElement('div');
                gptSection.className = 'gpt-analysis-section';
                resultsContainer.appendChild(gptSection);
            }

            gptSection.appendChild(container);
        }
    }

    /**
     * Создает блок стенограммы
     */
    static _createTranscriptBlock(transcript) {
        // Удаляем старый контейнер если есть
        const oldContainer = document.getElementById('transcript-container');
        if (oldContainer) {
            oldContainer.remove();
        }
        
        const transcriptContainer = document.createElement('div');
        transcriptContainer.id = 'transcript-container';
        transcriptContainer.className = 'gpt-analysis-section mt-4';
        
        let transcriptHtml = `
            <div class="analysis-header">
                <h5>Стенограмма</h5>
            </div>
            <div class="analysis-content">
        `;
        
        if (transcript) {
            transcriptHtml += `
                <div class="analysis-text">${transcript}</div>
                <div class="download-section mt-3">
                    <button class="btn btn-success" onclick="GPTAnalysisRenderer.downloadTranscript()">
                        <i class="fas fa-download me-2"></i>
                        Скачать стенограмму
                    </button>
                </div>
            `;
        } else {
            transcriptHtml += `
                <div class="alert alert-warning">
                    <i class="fas fa-exclamation-triangle me-2"></i>
                    Стенограмма не найдена
                </div>
            `;
        }
        
        transcriptHtml += `
            </div>
        `;
        
        transcriptContainer.innerHTML = transcriptHtml;
        transcriptContainer.style.display = 'block';
        
        // Сохраняем данные для скачивания
        transcriptContainer.dataset.transcriptData = transcript;
        
        // Добавляем в результаты
        const resultsContainer = document.querySelector('#results-container');
        if (resultsContainer) {
            const newSection = document.createElement('div');
            newSection.className = 'row mb-4';
            newSection.innerHTML = `
                <div class="col-12">
                    ${transcriptContainer.outerHTML}
                </div>
            `;
            // Добавляем в конец результатов
            resultsContainer.appendChild(newSection);
        }
    }
    
    /**
     * Создает блок протокола совещания
     */
    static _createProtocolBlock(protocol, gpt_stats) {
        // Удаляем старый контейнер если есть
        const oldContainer = document.getElementById('protocol-container');
        if (oldContainer) {
            oldContainer.remove();
        }
        
        const protocolContainer = document.createElement('div');
        protocolContainer.id = 'protocol-container';
        protocolContainer.className = 'gpt-analysis-section mt-4';
        
        let protocolHtml = `
            <div class="analysis-header">
                <h5>Протокол совещания</h5>
            </div>
            <div class="analysis-content">
        `;
        
        if (this.analysisError) {
            protocolHtml += `
                <div class="alert alert-warning">
                    <i class="fas fa-exclamation-triangle me-2"></i>
                    Ошибка анализа: ${this.analysisError}
                </div>
            `;
        } else if (protocol) {
            // Обрабатываем протокол для веб-версии
            const formattedProtocol = this._formatProtocolForWeb(protocol);
            protocolHtml += `
                <div class="analysis-text">${formattedProtocol}</div>
                <div class="download-section mt-3">
                    <button class="btn btn-success" onclick="GPTAnalysisRenderer.downloadProtocol()">
                        <i class="fas fa-download me-2"></i>
                        Скачать протокол
                    </button>
                </div>
            `;
        } else {
            protocolHtml += `
                <div class="alert alert-warning">
                    <i class="fas fa-exclamation-triangle me-2"></i>
                    Протокол совещания не найден
                </div>
            `;
        }
        
                // Статистика обработки
                if (gpt_stats || this.processingTime) {
                    protocolHtml += `
                        <div class="analysis-stats mt-3">
                            <small class="text-muted">
                                <i class="fas fa-clock me-1"></i>
                                Время обработки: ${APIService.formatDuration(this.processingTime)}
                            </small>
                        </div>
                    `;
                }
        
        protocolHtml += `
            </div>
        `;
        
        protocolContainer.innerHTML = protocolHtml;
        protocolContainer.style.display = 'block';
        
        // Сохраняем данные для скачивания
        protocolContainer.dataset.protocolData = protocol;
        
        // Добавляем в результаты
        const resultsContainer = document.querySelector('#results-container');
        if (resultsContainer) {
            const newSection = document.createElement('div');
            newSection.className = 'row mb-4';
            newSection.innerHTML = `
                <div class="col-12">
                    ${protocolContainer.outerHTML}
                </div>
            `;
            // Добавляем в конец результатов
            resultsContainer.appendChild(newSection);
        }
    }
    
    /**
     * Скачивает стенограмму в Word формате
     */
    static async downloadTranscript() {
        const container = document.getElementById('transcript-container');
        if (!container) {
            console.error('❌ Контейнер transcript-container не найден!');
            return;
        }
        
        const transcriptData = container.dataset.transcriptData;
        
        if (!transcriptData) {
            console.error('❌ Данные стенограммы не найдены в dataset!');
            return;
        }
        
        try {
            
            // Отправляем запрос на backend для создания Word документа
            const response = await fetch('/api/export-word', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    type: 'transcript',
                    content: transcriptData,
                    filename: `Стенограмма_совещания_${new Date().toISOString().split('T')[0]}`
                })
            });
            
            
            if (!response.ok) {
                const errorText = await response.text();
                console.error(`❌ API ошибка: ${response.status} - ${errorText}`);
                throw new Error(`HTTP error! status: ${response.status}, message: ${errorText}`);
            }
            
            // Создаем blob из ответа
            const blob = await response.blob();
            
            // Создаем ссылку для скачивания
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `Стенограмма_совещания_${new Date().toISOString().split('T')[0]}.docx`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);
            
            
        } catch (error) {
            console.error('Ошибка скачивания стенограммы:', error);
            // Fallback: скачиваем как текстовый файл
            const blob = new Blob([transcriptData], { type: 'text/plain;charset=utf-8' });
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = `Стенограмма_совещания_${new Date().toISOString().split('T')[0]}.txt`;
            link.click();
        }
    }
    
    /**
     * Скачивает протокол в Word формате
     */
    static async downloadProtocol() {
        const container = document.getElementById('protocol-container');
        if (!container) {
            console.error('❌ Контейнер protocol-container не найден!');
            return;
        }
        
        const protocolData = container.dataset.protocolData;
        
        if (!protocolData) {
            console.error('❌ Данные протокола не найдены в dataset!');
            return;
        }
        
        try {
            
            // Отправляем запрос на backend для создания Word документа
            const response = await fetch('/api/export-word', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    type: 'protocol',
                    content: protocolData,
                    filename: `Протокол_совещания_${new Date().toISOString().split('T')[0]}`
                })
            });
            
            
            if (!response.ok) {
                const errorText = await response.text();
                console.error(`❌ API ошибка: ${response.status} - ${errorText}`);
                throw new Error(`HTTP error! status: ${response.status}, message: ${errorText}`);
            }
            
            // Создаем blob из ответа
            const blob = await response.blob();
            
            // Создаем ссылку для скачивания
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `Протокол_совещания_${new Date().toISOString().split('T')[0]}.docx`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);
            
            
        } catch (error) {
            console.error('Ошибка скачивания протокола:', error);
            // Fallback: скачиваем как текстовый файл
            const blob = new Blob([protocolData], { type: 'text/plain;charset=utf-8' });
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = `Протокол_совещания_${new Date().toISOString().split('T')[0]}.txt`;
            link.click();
        }
    }



    /**
     * Очищает все результаты GPT анализа
     */
    static clearGPTAnalysis() {
        // Удаляем контейнеры анализа
        const containers = document.querySelectorAll('.gpt-analysis-container');
        containers.forEach(container => container.remove());

        // Очищаем стили отладки
        const debugStyles = document.getElementById('debug-styles');
        if (debugStyles) {
            debugStyles.remove();
        }

        console.log('🧹 Очищены результаты GPT анализа');
    }

    /**
     * Форматирует протокол для веб-версии
     */
    static _formatProtocolForWeb(protocol) {
        if (!protocol) return 'Информация не определена';
        
        return protocol
            // Убираем заголовок ### Протокол совещания
            .replace(/^### Протокол совещания\s*\n?/gm, '')
            // Убираем #### у подзаголовков и добавляем двоеточие с жирным шрифтом
            .replace(/^#### (Саммари совещания|Саммари по участникам|Список задач)\s*$/gm, '<strong>$1:</strong>')
            // Обрабатываем специальные поля с жирным шрифтом
            .replace(/\*\*(Дата|Поднятые темы)\*\*:/g, '<strong>$1:</strong>')
            // Заменяем звездочки на тире в полях задач, сохраняя отступы
            .replace(/^(\s*)\*\s+(Ответственный|Дедлайн|Комментарий):/gm, '$1- $2:')
            // Убираем любые оставшиеся звездочки
            .replace(/\*\*(.*?)\*\*/g, '$1')
            // Заменяем переносы строк на <br>
            .replace(/\n/g, '<br>')
            .replace(/\r/g, '');
    }

    /**
     * Форматирует текст для отображения
     */
    static _formatText(text) {
        if (!text) return 'Информация не определена';
        
        // Заменяем переносы строк на <br>
        return text.replace(/\n/g, '<br>').replace(/\r/g, '');
    }

    // Для обратной совместимости
    static showDialogAnalysis(analysis) {
        return this.showConferenceAnalysis(analysis);
    }

    /**
     * Показать ошибку анализа
     */
    static showAnalysisError(message) {
        // Удаляем старые контейнеры если есть
        const oldTranscriptContainer = document.getElementById('transcript-container');
        const oldProtocolContainer = document.getElementById('protocol-container');
        if (oldTranscriptContainer) oldTranscriptContainer.remove();
        if (oldProtocolContainer) oldProtocolContainer.remove();
        
        const analysisContainer = document.createElement('div');
        analysisContainer.id = 'gpt-analysis-container';
        analysisContainer.className = 'gpt-analysis-section mt-4';

        const errorHtml = `
            <div class="analysis-header">
                <h5>Анализ совещания</h5>
            </div>
            <div class="analysis-content">
                <div class="alert alert-warning">
                    <i class="fas fa-exclamation-triangle me-2"></i>
                    ${message || 'Произошла ошибка при анализе совещания'}
                </div>
            </div>
        `;

        analysisContainer.innerHTML = errorHtml;
        analysisContainer.style.display = 'block';

        // Добавляем в результаты если еще не добавлено
        const resultsContainer = document.querySelector('#results-container');
        if (resultsContainer && !document.getElementById('gpt-analysis-container')) {
            const newSection = document.createElement('div');
            newSection.className = 'row mb-4';
            newSection.innerHTML = `
                <div class="col-12">
                    ${analysisContainer.outerHTML}
                </div>
            `;
            resultsContainer.appendChild(newSection);
        }
    }
}

// Делаем функции доступными глобально для onclick обработчиков
window.downloadTranscript = GPTAnalysisRenderer.downloadTranscript.bind(GPTAnalysisRenderer);
window.downloadProtocol = GPTAnalysisRenderer.downloadProtocol.bind(GPTAnalysisRenderer);