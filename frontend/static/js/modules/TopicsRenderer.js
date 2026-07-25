/**
 * Модуль для отображения тем звонков
 */
export class TopicsRenderer {

    /**
     * Показывает базовую статистику в режиме отладки
     */
    static displayBasicStats(stats) {
        console.log('📊 TopicsRenderer: показываем базовую статистику');

        // Очищаем предыдущие темы
        this.clearTopics();

        // Создаем контейнер для статистики
        let topicsContainer = document.getElementById('call-topics-container');
        if (!topicsContainer) {
            topicsContainer = document.createElement('div');
            topicsContainer.id = 'call-topics-container';
            topicsContainer.className = 'call-topics-section';

            const resultsHeader = document.querySelector('.results-header');
            if (resultsHeader && resultsHeader.parentNode) {
                resultsHeader.parentNode.insertBefore(topicsContainer, resultsHeader.nextSibling);
            }
        }

        let statsHtml = `
            <div class="debug-stats">
                <h5>📈 Базовая статистика</h5>
                <div class="stats-summary">
                    <div class="stat-card">
                        <div class="stat-value">${stats.final_segments_count || 0}</div>
                        <div class="stat-label">Сегментов речи</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-value">${stats.detected_speakers || 0}</div>
                        <div class="stat-label">Обнаружено спикеров</div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-value">${Math.round((stats.total_duration || 0) / 60 * 100) / 100}</div>
                        <div class="stat-label">Минут разговора</div>
                    </div>
                </div>
                ${stats.speakers ? `
                    <div class="speakers-breakdown">
                        <h6>Распределение по спикерам:</h6>
                        ${Object.entries(stats.speakers).map(([speaker, data]) => `
                            <div class="speaker-stat">
                                <span class="speaker-label">Спикер ${speaker}</span>
                                <span class="speaker-duration">${Math.round(data.total_duration / 60 * 100) / 100} мин</span>
                                <span class="speaker-segments">${data.segments_count} сегментов</span>
                            </div>
                        `).join('')}
                    </div>
                ` : ''}
            </div>
        `;

        topicsContainer.innerHTML = statsHtml;

        // Добавляем стили для отладки
        if (!document.getElementById('debug-styles')) {
            const style = document.createElement('style');
            style.id = 'debug-styles';
            style.textContent = `
                .debug-stats { padding: 20px; background: #f8f9fa; border-radius: 8px; margin: 20px 0; }
                .stats-summary { display: flex; gap: 20px; margin-bottom: 20px; }
                .stat-card { text-align: center; padding: 15px; background: white; border-radius: 6px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
                .stat-value { font-size: 24px; font-weight: bold; color: #007bff; }
                .stat-label { font-size: 12px; color: #666; margin-top: 5px; }
                .speakers-breakdown { margin-top: 20px; }
                .speaker-stat { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #eee; }
                .speaker-label { font-weight: bold; }
                .speaker-duration, .speaker-segments { color: #666; font-size: 14px; }
                .debug-mode { border-left: 4px solid #17a2b8; }
            `;
            document.head.appendChild(style);
        }
    }
    /**
     * Отображает темы звонков
     */
    static displayCallTopics(analysisResult) {
        const { topics, call_type } = analysisResult;
        
        // Найдем или создадим контейнер для тем
        let topicsContainer = document.getElementById('call-topics-container');
        if (!topicsContainer) {
            topicsContainer = document.createElement('div');
            topicsContainer.id = 'call-topics-container';
            topicsContainer.className = 'call-topics-section';
            
            // Вставляем после заголовка результатов
            const resultsHeader = document.querySelector('.results-header');
            if (resultsHeader && resultsHeader.parentNode) {
                resultsHeader.parentNode.insertBefore(topicsContainer, resultsHeader.nextSibling);
            }
        }

        let topicsHtml = `
            <div class="topics-header">
                <h5>Тема звонка</h5>
                <div class="call-type-badge call-type-${call_type}">
                    <i class="fas fa-${call_type === 'incoming' ? 'phone-alt' : call_type === 'outgoing' ? 'phone' : 'question-circle'}"></i>
                    ${call_type === 'incoming' ? 'Входящий' : call_type === 'outgoing' ? 'Исходящий' : 'Неизвестно'}
                </div>
            </div>
            <div class="topics-content">
        `;

        if (topics && topics.length > 0) {
            topics.forEach(topic => {
                const confidence = Math.round((topic.confidence || 0) * 100);
                const confidenceClass = confidence >= 80 ? 'high' : confidence >= 50 ? 'medium' : 'low';
                
                let keywordsHtml = '';
                if (topic.keywords && topic.keywords.length > 0) {
                    keywordsHtml = `
                        <div class="topic-keywords">
                            ${topic.keywords.slice(0, 5).map(keyword => 
                                `<span class="topic-keyword">${keyword}</span>`
                            ).join('')}
                        </div>
                    `;
                }
                
                topicsHtml += `
                    <div class="topic-card topic-primary">
                        <div class="topic-main">
                            <div class="topic-name">${topic.topic}</div>
                            <div class="topic-confidence confidence-${confidenceClass}">
                                ${confidence}%
                            </div>
                        </div>
                        ${keywordsHtml}
                    </div>
                `;
            });
        } else {
            // Показываем что тема определяется
            topicsHtml += `
                <div class="topic-card topic-analyzing">
                    <div class="topic-main">
                        <div class="topic-name">
                            <i class="fas fa-spinner fa-spin me-2"></i>
                            Определяем тему звонка...
                        </div>
                    </div>
                </div>
            `;
        }

        topicsHtml += '</div>';
        topicsContainer.innerHTML = topicsHtml;
        topicsContainer.style.display = 'block';
    }

    /**
     * Обновляет темы на основе результатов GPT
     */
    static updateTopicsFromGPT(gptResults) {
        const topicsContainer = document.getElementById('call-topics-container');
        if (!topicsContainer) return;
        
        const { main_topic, topics = [], call_type } = gptResults;
        
        let topicsHtml = `
            <div class="topics-header">
                <h5>Тема звонка</h5>
                <div class="call-type-badge call-type-${call_type}">
                    <i class="fas fa-${call_type === 'incoming' ? 'phone-alt' : call_type === 'outgoing' ? 'phone' : 'question-circle'}"></i>
                    ${call_type === 'incoming' ? 'Входящий' : call_type === 'outgoing' ? 'Исходящий' : 'Неизвестно'}
                </div>
            </div>
            <div class="topics-content">
        `;

        // Основная тема
        if (main_topic && main_topic !== 'Ошибка обработки') {
            topicsHtml += `
                <div class="topic-card topic-primary">
                    <div class="topic-main">
                        <div class="topic-name">${main_topic}</div>
                    </div>
                </div>
            `;
        }

        // Дополнительные темы если есть
        if (topics && topics.length > 0) {
            topics.forEach(topic => {
                if (topic !== main_topic) {
                    topicsHtml += `
                        <div class="topic-card">
                            <div class="topic-main">
                                <div class="topic-name">${topic}</div>
                            </div>
                        </div>
                    `;
                }
            });
        }

        topicsHtml += '</div>';
        topicsContainer.innerHTML = topicsHtml;
    }

    /**
     * Показывает ошибку GPT анализа
     */
    static showGPTError(errorMessage) {
        console.warn('GPT Error:', errorMessage);
        
        const topicsContainer = document.getElementById('call-topics-container');
        if (topicsContainer) {
            const errorHtml = `
                <div class="topics-header">
                    <h5><i class="fas fa-exclamation-triangle me-2"></i>Анализ недоступен</h5>
                </div>
                <div class="topics-content">
                    <div class="topic-card topic-error">
                        <div class="topic-main">
                            <div class="topic-name">
                                <i class="fas fa-exclamation-circle me-2"></i>
                                ${errorMessage}
                            </div>
                        </div>
                    </div>
                </div>
            `;
            topicsContainer.innerHTML = errorHtml;
        }
    }

    /**
     * Очищает контейнер тем
     */
    static clearTopics() {
        const topicsContainer = document.getElementById('call-topics-container');
        if (topicsContainer) {
            topicsContainer.innerHTML = '';
        }

        // Очищаем стили отладки
        const debugStyles = document.getElementById('debug-styles');
        if (debugStyles) {
            debugStyles.remove();
        }
    }
} 