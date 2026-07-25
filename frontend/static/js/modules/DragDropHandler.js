export class DragDropHandler {
    constructor(dropZone, onFileDrop) {
        this.dropZone = dropZone;
        this.onFileDrop = onFileDrop;
        this.dragCounter = 0;
        this.setupEventListeners();
    }

    setupEventListeners() {
        if (!this.dropZone) return;
        this.dropZone.addEventListener('dragenter', (e) => this.handleDragEnter(e));
        this.dropZone.addEventListener('dragover', (e) => this.handleDragOver(e));
        this.dropZone.addEventListener('dragleave', (e) => this.handleDragLeave(e));
        this.dropZone.addEventListener('drop', (e) => this.handleDrop(e));
    }

    handleDragEnter(e) {
        e.preventDefault(); e.stopPropagation();
        this.dragCounter++;
        if (e.dataTransfer.items?.length) this.dropZone.classList.add('drag-over');
    }

    handleDragOver(e) { e.preventDefault(); e.stopPropagation(); }

    handleDragLeave(e) {
        e.preventDefault(); e.stopPropagation();
        if (--this.dragCounter === 0) this.dropZone.classList.remove('drag-over');
    }

    handleDrop(e) {
        e.preventDefault(); e.stopPropagation();
        this.dragCounter = 0;
        this.dropZone.classList.remove('drag-over');
        const files = Array.from(e.dataTransfer.files);
        if (files.length) this.onFileDrop?.(files);
    }

    reset() {
        this.dragCounter = 0;
        this.dropZone?.classList.remove('drag-over');
    }

    destroy() {
        if (!this.dropZone) return;
        this.dropZone.removeEventListener('dragenter', this.handleDragEnter);
        this.dropZone.removeEventListener('dragover', this.handleDragOver);
        this.dropZone.removeEventListener('dragleave', this.handleDragLeave);
        this.dropZone.removeEventListener('drop', this.handleDrop);
    }
}
