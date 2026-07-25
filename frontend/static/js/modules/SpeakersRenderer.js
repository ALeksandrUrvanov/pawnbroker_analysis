/**
 * Модуль для отображения информации об участниках совещания
 */
export class SpeakersRenderer {
    /**
     * Отображает информацию об участниках
     */
    static displaySpeakersInfo(analysisResult, speakerRoles) {
        const { participants_info } = analysisResult;
        const speakersGrid = document.querySelector('.speakers-grid');
        
        if (!speakersGrid) return;
        
        speakersGrid.innerHTML = '';
        
        participants_info.forEach((participant, index) => {
            const participantCard = this.createParticipantCard(participant, index, speakerRoles);
            speakersGrid.appendChild(participantCard);
        });
    }

    /**
     * Создает карточку участника
     */
    static createParticipantCard(participant, index, speakerRoles) {
        const card = document.createElement('div');
        card.className = `speaker-card speaker-${participant.participant_id}`;
        
        const totalMinutes = Math.floor(participant.total_duration / 60);
        const totalSeconds = Math.floor(participant.total_duration % 60);
        const formattedDuration = `${totalMinutes}:${totalSeconds.toString().padStart(2, '0')}`;
        
        // Получаем роль участника
        const speakerRole = this.getSpeakerRole(participant.participant_id, speakerRoles);
        const iconClass = 'fas fa-user';
        
        card.innerHTML = `
            <div class="speaker-header">
                <div class="speaker-icon">
                    <i class="${iconClass}"></i>
                </div>
                <div class="speaker-name">${speakerRole}</div>
            </div>
            <div class="speaker-stats">
                <div class="speaker-stat">
                    <div class="speaker-stat-label">Время речи</div>
                    <div class="speaker-stat-value">${formattedDuration}</div>
                </div>
                <div class="speaker-stat">
                    <div class="speaker-stat-label">Сегментов</div>
                    <div class="speaker-stat-value">${participant.segments_count}</div>
                </div>
            </div>
        `;
        
        return card;
    }

    /**
     * Устанавливает роли спикеров по умолчанию
     */
    static setDefaultSpeakerRoles(analysisResult) {
        const speakerRoles = {};
        
        // Просто нумеруем спикеров
        const uniqueSpeakers = [...new Set(analysisResult.diarization_data.map(s => s.speaker))];
        
        uniqueSpeakers.forEach((speakerId, index) => {
            speakerRoles[speakerId] = `Спикер ${index + 1}`;
        });
        
        console.log('📝 Установлены роли спикеров:', speakerRoles);
        return speakerRoles;
    }

    /**
     * Получает роль спикера
     */
    static getSpeakerRole(speakerId, speakerRoles) {
        return speakerRoles[speakerId] || `Спикер ${speakerId + 1}`;
    }

    /**
     * Обновляет роли спикеров
     */
    static updateSpeakerRoles(gptResults) {
        const updatedRoles = {};
        
        if (gptResults.speakers && Array.isArray(gptResults.speakers)) {
            gptResults.speakers.forEach(speaker => {
                if (speaker.speaker_id !== undefined && speaker.role) {
                    updatedRoles[speaker.speaker_id] = speaker.role;
                    
                    // Обновляем отображение
                    const speakerCard = document.querySelector(`.speaker-card.speaker-${speaker.speaker_id}`);
                    if (speakerCard) {
                        const speakerNameElement = speakerCard.querySelector('.speaker-name');
                        if (speakerNameElement) {
                            speakerNameElement.textContent = speaker.role;
                            speakerNameElement.classList.add('role-updated');
                        }
                    }
                }
            });
        }
        
        return updatedRoles;
    }

    /**
     * Показывает анимацию анализа спикера
     */
    static showAnalyzingAnimation(speakerId) {
        const speakerCard = document.querySelector(`.speaker-card.speaker-${speakerId}`);
        if (speakerCard) {
            speakerCard.classList.add('analyzing');
        }
    }

    /**
     * Скрывает анимацию анализа спикера
     */
    static hideAnalyzingAnimation(speakerId) {
        const speakerCard = document.querySelector(`.speaker-card.speaker-${speakerId}`);
        if (speakerCard) {
            speakerCard.classList.remove('analyzing');
        }
    }

    /**
     * Очищает всю информацию о спикерах
     */
    static clearSpeakers() {
        const speakersGrid = document.querySelector('.speakers-grid');
        if (speakersGrid) {
            speakersGrid.innerHTML = '';
        }
    }
} 