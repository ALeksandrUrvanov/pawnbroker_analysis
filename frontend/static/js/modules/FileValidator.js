export class FileValidator {
    static SUPPORTED_FORMATS = ['video/x-msvideo', 'video/avi', 'application/x-troff-msvideo', 'video/mp4', 'video/mpeg'];
    static MAX_FILE_SIZE = 10 * 1024 * 1024 * 1024; // 10 GB

    static validateFile(file) {
        if (!file) throw new Error('Файл не выбран');
        if (file.size > this.MAX_FILE_SIZE) {
            throw new Error(`Файл ${file.name} слишком большой. Максимум: ${(this.MAX_FILE_SIZE / 1024 ** 3).toFixed(0)} GB`);
        }
        if (!this.SUPPORTED_FORMATS.includes(file.type) && !this.isValidVideoExtension(file.name)) {
            throw new Error(`Файл ${file.name}: неподдерживаемый формат. Поддерживаются: AVI, MP4`);
        }
        return true;
    }

    /** Валидирует массив: каждый файл + суммарный размер. */
    static validateFiles(files) {
        if (!files?.length) throw new Error('Файлы не выбраны');
        for (const f of files) this.validateFile(f);
        const total = files.reduce((s, f) => s + f.size, 0);
        if (total > this.MAX_FILE_SIZE) {
            throw new Error(`Суммарный размер (${(total / 1024 ** 3).toFixed(1)} GB) превышает лимит 10 GB`);
        }
        return true;
    }

    static isValidVideoExtension(name) {
        return name ? ['avi', 'mp4'].includes(name.split('.').pop().toLowerCase()) : false;
    }

    static formatFileSize(bytes) {
        if (!bytes) return '0 Bytes';
        const i = Math.floor(Math.log(bytes) / Math.log(1024));
        return parseFloat((bytes / 1024 ** i).toFixed(2)) + ' ' + ['Bytes', 'KB', 'MB', 'GB'][i];
    }

    static formatDuration(seconds) {
        if (isNaN(seconds) || seconds < 0) return '0 сек';
        const t = Math.round(seconds);
        const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
        if (h > 0) return `${h} ч ${m} мин ${s} сек`;
        if (m > 0) return `${m} мин ${s} сек`;
        return `${s} сек`;
    }
}
