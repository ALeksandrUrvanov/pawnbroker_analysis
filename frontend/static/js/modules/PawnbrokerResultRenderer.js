export class PawnbrokerResultRenderer {

    static currentData = null;

    static render(data) {
        this.currentData = data;
        const container = document.getElementById('results-container');
        if (!container) { console.error('Results container not found'); return; }

        container.innerHTML = '';
        container.style.display = 'block';

        if (data.status === 'partial_success' || data.status === 'error') {
            container.appendChild(this.renderWarning(data));
        }
        if (data.transcript) container.appendChild(this.renderTranscript(data.transcript));
        if (data.final_report) container.appendChild(this.renderFinalReport(data.final_report));
        if (data.dialogues?.length) container.appendChild(this.renderDialogues(data.dialogues, data.dialogues_analyses || []));
    }

    static renderWarning(data) {
        const el = document.createElement('div');
        el.className = 'alert alert-warning mb-4';
        el.innerHTML = `
            <h5><i class="fas fa-exclamation-triangle me-2"></i>Обработка завершена с ошибками</h5>
            <p class="mb-0">${data.message || 'Некоторые этапы анализа не были выполнены.'}</p>
            ${data.error ? `<p class="mb-0 mt-2"><small>Детали: ${this.escapeHtml(data.error)}</small></p>` : ''}
        `;
        return el;
    }

    static renderTranscript(transcript) {
        const el = document.createElement('div');
        el.className = 'card mb-4';
        el.innerHTML = `
            <div class="card-header">
                <h5 class="mb-0">
                    <i class="fas fa-file-alt me-2"></i>Стенограмма смены
                    <button class="btn btn-sm btn-outline-primary float-end" onclick="PawnbrokerResultRenderer.downloadTranscript()">
                        <i class="fas fa-download me-1"></i>Скачать
                    </button>
                </h5>
            </div>
            <div class="card-body"><pre class="transcript-text">${this.escapeHtml(transcript)}</pre></div>
        `;
        return el;
    }

    static renderDialogues(dialogues, analyses) {
        const section = document.createElement('div');
        section.className = 'card mb-4';

        const failed = analyses.filter(a => a.error || a.success === false).length;
        const ok = analyses.filter(a => a.success !== false && !a.error).length;
        const badge = failed > 0 ? `(${ok} ✓ / ${failed} ✗)` : `(${dialogues.length})`;

        const header = document.createElement('div');
        header.className = 'card-header';
        header.innerHTML = `
            <h5 class="mb-0">
                <i class="fas fa-comments me-2"></i>Анализ диалогов ${badge}
                <button class="btn btn-sm btn-outline-secondary float-end ms-2" onclick="PawnbrokerResultRenderer.collapseAll()">
                    <i class="fas fa-compress me-1"></i>Свернуть все
                </button>
                <button class="btn btn-sm btn-outline-secondary float-end" onclick="PawnbrokerResultRenderer.expandAll()">
                    <i class="fas fa-expand me-1"></i>Развернуть все
                </button>
            </h5>
        `;
        if (failed > 0) {
            const warn = document.createElement('div');
            warn.className = 'alert alert-warning mb-0 mt-2';
            warn.innerHTML = `<i class="fas fa-exclamation-triangle me-2"></i><strong>Внимание:</strong> ${failed} диалогов завершились с ошибкой анализа.`;
            header.appendChild(warn);
        }

        const body = document.createElement('div');
        body.className = 'card-body';

        const legend = document.createElement('div');
        legend.className = 'mb-3 p-2 bg-light rounded';
        legend.style.fontSize = '0.9rem';
        legend.innerHTML = `
            <strong>Процент выполнения скрипта:</strong>
            <span class="text-success ms-2">≥ 80%</span>
            <span class="text-warning ms-2">≥ 60%</span>
            <span class="text-danger ms-2">< 60%</span>
        `;
        body.appendChild(legend);

        const accordion = document.createElement('div');
        accordion.className = 'accordion';
        accordion.id = 'dialoguesAccordion';
        dialogues.forEach((d, i) => accordion.appendChild(this.renderDialogueItem(d, analyses.find(a => a.dialogue_id === i + 1), i)));
        body.appendChild(accordion);
        section.appendChild(header);
        section.appendChild(body);
        return section;
    }

    /** Извлекает сценарий из поля "scenario" JSON-блока анализа. */
    static extractScenarioFromAnalysis(analysis) {
        if (!analysis?.analysis) return null;
        const m = analysis.analysis.match(/"scenario"\s*:\s*"([^"]+)"/);
        return m ? m[1].trim() : null;
    }

    static renderDialogueItem(dialogue, analysis, index) {
        const id = index + 1;
        const itemId = `dialogue-${id}`;
        const scenario = this.extractScenarioFromAnalysis(analysis) || dialogue.operation_type || 'Операция';

        let icon = '📋', cls = '';
        if (analysis?.error || analysis?.success === false) {
            icon = '💥'; cls = 'text-danger';
        } else if (analysis?.analysis) {
            const m = analysis.analysis.match(/completion_rate["\s:]+(\d+\.?\d*)/i);
            if (m) {
                const pct = parseFloat(m[1]);
                icon = '';
                cls = pct >= 80 ? 'text-success' : pct >= 60 ? 'text-warning' : 'text-danger';
            }
        }

        const el = document.createElement('div');
        el.className = 'accordion-item';
        el.innerHTML = `
            <h2 class="accordion-header" id="heading-${itemId}">
                <button class="accordion-button collapsed ${cls}" type="button"
                        data-bs-toggle="collapse" data-bs-target="#collapse-${itemId}"
                        aria-expanded="false" aria-controls="collapse-${itemId}">
                    ${icon ? `<span class="me-2">${icon}</span>` : ''}
                    <strong>Диалог #${id}:</strong>
                    <span class="ms-2">${this.escapeHtml(scenario)}</span>
                    <span class="ms-2 text-muted">| ${dialogue.start || ''} - ${dialogue.end || ''}</span>
                </button>
            </h2>
            <div id="collapse-${itemId}" class="accordion-collapse collapse"
                 aria-labelledby="heading-${itemId}" data-bs-parent="#dialoguesAccordion">
                <div class="card-body">${this.renderDialogueContent(dialogue, analysis, id)}</div>
            </div>
        `;
        return el;
    }

    static renderDialogueContent(dialogue, analysis, dialogueId) {
        const completionMatch = analysis?.analysis?.match(/completion_rate["\s:]+(\d+\.?\d*)/i);
        const completionRate = completionMatch ? parseFloat(completionMatch[1]) : null;

        let html = `
            <div class="mb-3">
                <h6><i class="fas fa-info-circle me-2"></i>Информация о диалоге</h6>
                <ul>
                    <li><strong>Описание:</strong> ${dialogue.summary}</li>
                    ${completionRate !== null ? `<li><strong>Выполнение скрипта:</strong> ${completionRate}%</li>` : ''}
                </ul>
            </div>
        `;

        if (analysis?.error || analysis?.success === false) {
            html += `
                <div class="alert alert-danger mb-3" role="alert">
                    <h6><i class="fas fa-exclamation-triangle me-2"></i>Ошибка анализа диалога</h6>
                    <p class="mb-0">${this.escapeHtml(analysis.error || 'Неизвестная ошибка')}</p>
                </div>
                <p class="text-muted">Автоматический анализ качества не выполнен из-за технической ошибки.</p>
            `;
        } else if (analysis?.analysis) {
            if (dialogue.full_transcript) {
                html += `
                    <div class="mb-3">
                        <h6><i class="fas fa-comments me-2"></i>Транскрипт диалога</h6>
                        <div class="transcript-text">${this.escapeHtml(dialogue.full_transcript)}</div>
                    </div>
                `;
            }
            html += `
                <div class="mb-3">
                    <h6><i class="fas fa-chart-bar me-2"></i>Анализ качества</h6>
                    <div class="analysis-content">${this.formatAnalysisText(analysis.analysis)}</div>
                </div>
                <div>
                    <button class="btn btn-sm btn-outline-primary" onclick="PawnbrokerResultRenderer.downloadDialogue(${dialogueId})">
                        <i class="fas fa-download me-1"></i>Скачать
                    </button>
                </div>
            `;
        } else {
            html += '<p class="text-muted">Анализ не выполнен</p>';
        }
        return html;
    }

    static renderFinalReport(report) {
        const el = document.createElement('div');
        el.className = 'card mb-4';
        el.innerHTML = `
            <div class="card-header">
                <h5 class="mb-0">
                    <i class="fas fa-file-contract me-2"></i>Итоговый отчет по смене
                    <button class="btn btn-sm btn-outline-primary float-end" onclick="PawnbrokerResultRenderer.downloadReport()">
                        <i class="fas fa-download me-1"></i>Скачать
                    </button>
                </h5>
            </div>
            <div class="card-body">
                <div class="report-content">${this.formatReportText(report.replace(/##\s*СВОДКА ПО СМЕНЕ\s*/gi, ''))}</div>
            </div>
        `;
        return el;
    }

    /** Убирает markdown-артефакты из анализа диалога (ЧАСТЬ 2, JSON-блоки, нумерацию 1-3) и конвертирует в HTML. */
    static formatAnalysisText(text) {
        text = text.replace(/##\s*(ЧАСТЬ 1:\s*ТЕКСТОВЫЙ ОТЧЁТ|ОТЧЁТ ПО ДИАЛОГУ)\s*/gi, '');
        text = text.replace(/\*\*1\.\s*Тип сценария:\*\*[^\n]*/gi, '');
        text = text.replace(/\*\*2\.\s*Результат диалога:\*\*[^\n]*/gi, '');
        text = text.replace(/\*\*3\.\s*Оценка по этапам:\*\*\s*/gi, '');
        text = text.replace(/^3\.\s*Оценка по этапам:\s*/gim, '');

        // Нормализуем заголовки «Этап X:» → **Этап X: Название** (построчно для надёжности)
        if (/^Этап\s+\d+:/.test(text)) {
            text = text.replace(/^(Этап\s+\d+:[^\n]*)/, m => `**${m.replace(/\*+/g, '').replace(/\s*\(Строго!\)\s*/g, '').trim()}**`);
        }
        text = text.split('\n').map(line => {
            if (/Этап\s+\d+:/.test(line)) {
                const indent = line.match(/^(\s*)/)?.[1] ?? '';
                const m = line.match(/Этап\s+\d+:[^\n]*/);
                if (m) {
                    const clean = m[0].replace(/\*+/g, '').replace(/\s*\(Строго!\)\s*/g, '').replace(/\s+/g, ' ').trim();
                    return `${indent}**${clean}**`;
                }
            }
            return line;
        }).join('\n');

        text = text.replace(/\*\*4\.\s*Критические упущения:\*\*/gi, '**Критические упущения:**');
        text = text.replace(/^4\.\s*Критические упущения:\s*/gim, '**Критические упущения:**');
        text = text.replace(/\*\*5\.\s*Итоговый вывод:\*\*/gi, '**Итоговый вывод:**');
        text = text.replace(/^5\.\s*Итоговый вывод:\s*/gim, '**Итоговый вывод:**');

        // Обрезаем ЧАСТЬ 2 с JSON
        const part2 = text.search(/##\s*ЧАСТЬ 2:\s*JSON ДЛЯ АГРЕГАЦИИ/gi);
        if (part2 !== -1) text = text.substring(0, part2);
        text = text.replace(/```json[\s\S]*?```/g, '');

        text = text.split('\n').map(l => /\*\*Этап\s+\d+:/.test(l) ? l : l.trim()).join('\n');
        text = text.replace(/\n{3,}/g, '\n\n').replace(/\n\n(#{1,6}\s)/g, '\n$1').replace(/\n\n(\*\*\d+\.)/g, '\n$1');
        text = text.replace(/^\s*\n+\s*(Этап\s+1:)/gim, '$1').replace(/\n+\s*(Этап\s+1:)/gim, '\n$1').trim();

        const etap1 = text.search(/Этап\s+1:/i);
        if (etap1 > 0) text = text.substring(etap1);

        // Финальная проверка форматирования заголовков этапов
        text = text.split('\n').map(line => {
            if (/Этап\s+\d+:/.test(line)) {
                const t = line.trim();
                if ((t.endsWith('**') && !t.startsWith('**')) || (!t.startsWith('**') || !t.endsWith('**'))) {
                    const clean = t.replace(/\*+/g, '').replace(/\s*\(Строго!\)\s*/g, '').trim();
                    if (/^Этап\s+\d+:/.test(clean)) return `**${clean}**`;
                }
            }
            return line;
        }).join('\n');

        text = this.convertMarkdownToHTML(text);
        return text.replace(/<p class="mb-2"><\/p>\s*/g, '').replace(/(<\/p>)\s*\n\s*\n\s*(<p)/g, '$1\n$2').replace(/\n{3,}/g, '\n\n').trim();
    }

    static formatReportText(text) {
        text = text.split('\n').map(l => l.trim()).join('\n');
        text = text.replace(/\n{3,}/g, '\n\n').replace(/\n\n(#{1,6}\s)/g, '\n$1').trim();
        text = this.convertMarkdownToHTML(text);
        return text.replace(/<p class="mb-2"><\/p>\s*/g, '').replace(/(<\/p>)\s*\n\s*\n\s*(<p)/g, '$1\n$2').replace(/\n{3,}/g, '\n\n').trim();
    }

    static convertMarkdownToHTML(text) {
        const lines = text.split('\n');
        const out = [];
        let inList = false, lastEmpty = false;

        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) {
                if (inList) { out.push('</ul>'); inList = false; }
                if (!lastEmpty) { out.push(''); lastEmpty = true; }
                continue;
            }
            lastEmpty = false;

            if (line.startsWith('### ') || line.startsWith('## ') || line.startsWith('# ')) {
                if (inList) { out.push('</ul>'); inList = false; }
                if (out.at(-1) === '') out.pop();
                const [pfx, cls] = line.startsWith('### ') ? ['### ', 'h6 class="mt-3 mb-2"']
                    : line.startsWith('## ') ? ['## ', 'h5 class="mt-4 mb-2"'] : ['# ', 'h4 class="mt-4 mb-2"'];
                out.push(`<${cls}>${this.escapeHtml(line.substring(pfx.length))}</${cls.split(' ')[0]}>`);
            } else if (/^-\s+(.+)$/.test(line)) {
                if (!inList) { out.push('<ul class="mb-2">'); inList = true; }
                out.push('<li>' + this.processInlineMarkdown(line.replace(/^-\s+(.+)$/, '$1')) + '</li>');
            } else {
                if (inList) { out.push('</ul>'); inList = false; }
                if (line.length) out.push('<p class="mb-2">' + this.processInlineMarkdown(line) + '</p>');
            }
        }
        if (inList) out.push('</ul>');

        return out.join('\n')
            .replace(/<p class="mb-2"><\/p>\s*/g, '')
            .replace(/>\s*\n\s*\n\s*</g, '>\n<')
            .replace(/(<\/h[4-6]>)\s*\n\s*\n\s*/g, '$1\n')
            .replace(/\s*\n\s*\n\s*(<\/ul>)/g, '\n$1')
            .replace(/(<ul[^>]*>)\s*\n\s*\n\s*/g, '$1\n')
            .replace(/\n{3,}/g, '\n\n').trim();
    }

    /** Конвертирует **жирный** и `код` в HTML, используя плейсхолдеры для безопасного escapeHtml. */
    static processInlineMarkdown(text) {
        const slots = [];
        let i = 0;
        text = text.replace(/\*\*(.+?)\*\*/g, (_, c) => { slots.push(`<strong>${this.escapeHtml(c)}</strong>`); return `__P${i++}__`; });
        text = text.replace(/`(.+?)`/g, (_, c) => { slots.push(`<code>${this.escapeHtml(c)}</code>`); return `__P${i++}__`; });
        text = this.escapeHtml(text);
        slots.forEach((html, idx) => { text = text.replace(`__P${idx}__`, html); });
        return text;
    }

    static async downloadTranscript() {
        if (!this.currentData?.transcript) { alert('Стенограмма не найдена'); return; }
        await this.downloadWord('transcript', this.currentData.transcript, 'Стенограмма_смены');
    }

    static async downloadDialogue(dialogueId) {
        const a = this.currentData?.dialogues_analyses?.find(x => x.dialogue_id === dialogueId);
        if (!a) { alert('Анализ диалога не найден'); return; }
        await this.downloadWord('dialogue', a.analysis, `Диалог_${dialogueId}`);
    }

    static async downloadReport() {
        if (!this.currentData?.final_report) { alert('Отчет не найден'); return; }
        await this.downloadWord('report', this.currentData.final_report, 'Отчет_по_смене');
    }

    static async downloadWord(type, content, filename) {
        try {
            const r = await fetch('/api/export-word', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type, content, filename }),
            });
            if (!r.ok) throw new Error('Ошибка экспорта');
            const url = URL.createObjectURL(await r.blob());
            const a = Object.assign(document.createElement('a'), { href: url, download: `${filename}.docx` });
            document.body.appendChild(a);
            a.click();
            URL.revokeObjectURL(url);
            a.remove();
        } catch (e) {
            console.error('Ошибка скачивания:', e);
            alert('Ошибка при скачивании файла');
        }
    }

    static expandAll() {
        document.getElementById('dialoguesAccordion')?.querySelectorAll('.accordion-collapse').forEach(c => new bootstrap.Collapse(c, { toggle: false }).show());
    }

    static collapseAll() {
        document.getElementById('dialoguesAccordion')?.querySelectorAll('.accordion-collapse').forEach(c => new bootstrap.Collapse(c, { toggle: false }).hide());
    }

    static escapeHtml(text) {
        const d = document.createElement('div');
        d.textContent = text;
        return d.innerHTML;
    }
}

// Экспорт в глобальную область для onclick-атрибутов в HTML
window.PawnbrokerResultRenderer = PawnbrokerResultRenderer;
