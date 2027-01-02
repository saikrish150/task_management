import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { DrawingDocument, DrawingPoint, DrawingStroke, DrawingTextBox, DrawingTool } from '../../core/models/domain.model';
import { makeId } from '../../core/utils/date.util';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

const COLORS = ['#d4af37', '#f5d67b', '#c9a86a', '#faf6ed', '#e11d2e', '#a8a29e', '#6b6660', '#141210'];
const SIZES = [2, 4, 8, 14];

/**
 * WebView 83 safe deep clone (replaces structuredClone, which requires Chrome 98+).
 */
export function cloneDrawingDoc(doc: DrawingDocument): DrawingDocument {
  return JSON.parse(JSON.stringify(doc)) as DrawingDocument;
}

/**
 * Lightweight HTML5 Canvas whiteboard supporting mouse, touch, and stylus input.
 * Persists vector strokes JSON and emits PNG thumbnails for the Notes gallery.
 * Compatible with Android 11 WebView 83+ (no structuredClone, guarded pointer capture,
 * non-passive touch listeners to prevent modal scroll hijacking).
 */
@Component({
  selector: 'app-drawing-canvas',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="canvas-shell">
      <div class="canvas-toolbar">
        <div class="tool-group" role="group" aria-label="Drawing tools">
          @for (t of tools; track t.id) {
            <button
              type="button"
              class="tool-btn"
              [class.tool-btn--active]="tool() === t.id"
              [title]="t.label"
              [attr.aria-label]="t.label"
              (click)="selectTool(t.id)"
            >
              <app-icon [name]="t.icon" [size]="15" />
            </button>
          }
        </div>

        <div class="tool-group" role="group" aria-label="Stroke colors">
          @for (c of colors; track c) {
            <button
              type="button"
              class="swatch"
              [class.swatch--active]="color() === c"
              [style.background]="c"
              [attr.aria-label]="'Color ' + c"
              (click)="color.set(c)"
            ></button>
          }
        </div>

        <div class="tool-group" role="group" aria-label="Stroke widths">
          @for (s of sizes; track s) {
            <button
              type="button"
              class="tool-btn size-btn"
              [class.tool-btn--active]="strokeSize() === s"
              [attr.aria-label]="'Brush size ' + s"
              (click)="strokeSize.set(s)"
            >
              {{ s }}
            </button>
          }
        </div>

        <div class="tool-group">
          <button type="button" class="tool-btn" title="Undo" aria-label="Undo" [disabled]="undoStack().length === 0" (click)="undo()">
            <app-icon name="undo" [size]="15" />
          </button>
          <button type="button" class="tool-btn" title="Redo" aria-label="Redo" [disabled]="redoStack().length === 0" (click)="redo()">
            <app-icon name="redo" [size]="15" />
          </button>
          <button type="button" class="tool-btn" title="Zoom out" aria-label="Zoom out" (click)="zoomBy(-0.2)">
            <app-icon name="zoom-out" [size]="15" />
          </button>
          <span class="zoom-label tabular-nums">{{ Math.round(zoom() * 100) }}%</span>
          <button type="button" class="tool-btn" title="Zoom in" aria-label="Zoom in" (click)="zoomBy(0.2)">
            <app-icon name="zoom-in" [size]="15" />
          </button>
          <button type="button" class="tool-btn" title="Clear canvas" aria-label="Clear canvas" (click)="clearAll()">
            <app-icon name="trash" [size]="15" />
          </button>
          <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="exportPng()">
            <app-icon name="download" [size]="14" />
            <span>PNG</span>
          </button>
        </div>
      </div>

      @if (pendingTextPoint()) {
        <div class="text-bar">
          <input
            type="text"
            class="sb-input text-bar__input"
            placeholder="Type label text and tap Place..."
            [value]="pendingTextValue()"
            (input)="onTextInput($event)"
            (keydown.enter)="placePendingText($event)"
          />
          <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="placePendingText()">Place</button>
          <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="cancelPendingText()">Cancel</button>
        </div>
      }

      <div class="canvas-viewport" #viewportEl>
        <canvas
          #canvasEl
          width="880"
          height="480"
          class="draw-canvas"
          (pointerdown)="onPointerDown($event)"
          (pointermove)="onPointerMove($event)"
          (pointerup)="onPointerUp($event)"
          (pointercancel)="onPointerUp($event)"
          (pointerleave)="onPointerLeave($event)"
        ></canvas>
      </div>
      <div class="canvas-hint">
        <span>{{ activeToolHint() }}</span>
        <span class="tabular-nums">{{ strokeCount() }} {{ strokeCount() === 1 ? 'stroke' : 'strokes' }}</span>
      </div>
    </div>
  `,
  styles: [
    `
      .canvas-shell { display: flex; flex-direction: column; }
      .canvas-shell > * + * { margin-top: 8px; }
      .canvas-toolbar { display: flex; flex-wrap: wrap; padding: 6px 8px 2px; border-radius: var(--radius-sm); background: var(--bg-subtle); border: 1px solid var(--border-subtle); align-items: center; }
      .tool-group { display: inline-flex; align-items: center; flex-wrap: wrap; margin: 0 8px 4px 0; }
      .tool-group > * + * { margin-left: 3px; }
      .tool-btn { width: 29px; height: 29px; border-radius: 6px; border: 1px solid transparent; display: inline-flex; align-items: center; justify-content: center; color: var(--text-secondary); }
      .tool-btn:hover { background: var(--bg-hover); color: var(--text-primary); }
      .tool-btn--active { background: var(--accent-soft); border-color: var(--accent-border); color: var(--accent-text); }
      .tool-btn:disabled { opacity: 0.35; }
      .size-btn { font-size: 0.7rem; font-weight: 600; }
      .swatch { width: 20px; height: 20px; border-radius: 999px; border: 2px solid var(--border-default); }
      .swatch--active { border-color: var(--gold-bright); transform: scale(1.12); }
      .zoom-label { font-size: 0.72rem; min-width: 36px; text-align: center; color: var(--text-secondary); }
      .text-bar { display: flex; align-items: center; padding: 8px; border-radius: var(--radius-sm); background: var(--accent-soft); border: 1px solid var(--accent-border); }
      .text-bar__input { flex: 1; min-width: 0; height: 34px; margin-right: 6px; }
      .text-bar > button + button { margin-left: 4px; }
      .canvas-viewport { position: relative; overflow: hidden; border-radius: var(--radius-md); border: 1px solid var(--border-default); background: #0b0b0b; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; display: flex; justify-content: center; }
      .draw-canvas { width: 100%; max-width: 880px; height: auto; max-height: min(40vh, 360px); display: block; touch-action: none; user-select: none; -webkit-user-select: none; cursor: crosshair; }
      .canvas-hint { display: flex; align-items: center; justify-content: space-between; font-size: 0.72rem; color: var(--text-muted); }
    `
  ]
})
export class DrawingCanvasComponent implements AfterViewInit, OnDestroy {
  readonly initialDoc = input<DrawingDocument | null>(null);
  readonly docChange = output<{ doc: DrawingDocument; thumbnail: string }>();

  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvasEl');

  readonly Math = Math;
  readonly colors = COLORS;
  readonly sizes = SIZES;
  readonly tools: { id: DrawingTool; label: string; icon: 'pen-tool' | 'eraser' | 'minus' | 'square' | 'circle' | 'arrow-right' | 'type' | 'move' }[] = [
    { id: 'pen', label: 'Pen', icon: 'pen-tool' },
    { id: 'highlighter', label: 'Highlighter', icon: 'pen-tool' },
    { id: 'eraser', label: 'Eraser', icon: 'eraser' },
    { id: 'line', label: 'Line', icon: 'minus' },
    { id: 'rect', label: 'Rectangle', icon: 'square' },
    { id: 'circle', label: 'Circle', icon: 'circle' },
    { id: 'arrow', label: 'Arrow', icon: 'arrow-right' },
    { id: 'text', label: 'Text Box', icon: 'type' },
    { id: 'pan', label: 'Pan', icon: 'move' }
  ];

  readonly tool = signal<DrawingTool>('pen');
  readonly color = signal('#d4af37');
  readonly strokeSize = signal(4);
  readonly zoom = signal(1);
  readonly strokeCount = signal(0);
  readonly pendingTextPoint = signal<DrawingPoint | null>(null);
  readonly pendingTextValue = signal('');

  private panX = 0;
  private panY = 0;
  private lastPan: DrawingPoint | null = null;
  private activePointerId: number | null = null;

  private doc: DrawingDocument = { version: 1, width: 880, height: 480, strokes: [], texts: [] };
  private activeStroke: DrawingStroke | null = null;
  readonly undoStack = signal<DrawingDocument[]>([]);
  readonly redoStack = signal<DrawingDocument[]>([]);
  private initialized = false;

  private readonly touchPreventListener = (event: TouchEvent): void => {
    event.preventDefault();
  };

  constructor() {
    effect(() => {
      const incoming = this.initialDoc();
      if (incoming && this.initialized) {
        this.doc = cloneDrawingDoc(incoming);
        this.strokeCount.set(this.doc.strokes.length + this.doc.texts.length);
        this.render();
      }
    });
  }

  ngAfterViewInit(): void {
    const incoming = this.initialDoc();
    if (incoming) {
      this.doc = cloneDrawingDoc(incoming);
      this.strokeCount.set(this.doc.strokes.length + this.doc.texts.length);
    }
    const canvas = this.canvasRef().nativeElement;
    // Prevent Android WebView scrollable modal from intercepting touch drags on the canvas.
    canvas.addEventListener('touchstart', this.touchPreventListener, { passive: false });
    canvas.addEventListener('touchmove', this.touchPreventListener, { passive: false });
    this.initialized = true;
    this.render();
  }

  ngOnDestroy(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (canvas) {
      canvas.removeEventListener('touchstart', this.touchPreventListener);
      canvas.removeEventListener('touchmove', this.touchPreventListener);
    }
  }

  activeToolHint(): string {
    const active = this.tool();
    if (active === 'text') return 'Tap anywhere on the canvas to place a label.';
    if (active === 'pan') return 'Drag to pan the canvas.';
    return `Tool: ${active} · Drag with finger, stylus, or mouse to draw.`;
  }

  selectTool(next: DrawingTool): void {
    this.tool.set(next);
    if (next !== 'text') {
      this.cancelPendingText();
    }
  }

  onTextInput(event: Event): void {
    this.pendingTextValue.set((event.target as HTMLInputElement).value);
  }

  placePendingText(event?: Event): void {
    event?.preventDefault();
    const pt = this.pendingTextPoint();
    const text = this.pendingTextValue().trim();
    if (!pt || !text) {
      this.cancelPendingText();
      return;
    }
    this.pushHistory();
    const box: DrawingTextBox = {
      id: makeId(),
      x: pt.x,
      y: pt.y,
      text,
      color: this.color(),
      fontSize: 20
    };
    this.doc.texts.push(box);
    this.cancelPendingText();
    this.syncCount();
    this.render();
    this.emitUpdate();
  }

  cancelPendingText(): void {
    this.pendingTextPoint.set(null);
    this.pendingTextValue.set('');
  }

  onPointerDown(event: PointerEvent): void {
    event.preventDefault();
    const canvas = this.canvasRef().nativeElement;
    this.activePointerId = event.pointerId;
    try {
      if (typeof canvas.setPointerCapture === 'function') {
        canvas.setPointerCapture(event.pointerId);
      }
    } catch {
      // Some older Android WebViews throw on synthetic/touch pointer capture.
    }

    const pt = this.toCanvasPoint(event);
    if (!pt) return;
    const activeTool = this.tool();

    if (activeTool === 'pan') {
      this.lastPan = { x: event.clientX, y: event.clientY };
      return;
    }

    if (activeTool === 'text') {
      this.pendingTextPoint.set(pt);
      this.pendingTextValue.set('');
      return;
    }

    this.pushHistory();
    this.activeStroke = {
      id: makeId(),
      tool: activeTool,
      color: activeTool === 'eraser' ? '#0b0b0b' : this.color(),
      size: activeTool === 'highlighter' ? this.strokeSize() * 3.5 : activeTool === 'eraser' ? this.strokeSize() * 4 : this.strokeSize(),
      opacity: activeTool === 'highlighter' ? 0.3 : 1,
      points: [pt]
    };
    this.render();
  }

  onPointerMove(event: PointerEvent): void {
    if (this.activePointerId !== null && event.pointerId !== this.activePointerId) return;
    if (this.tool() === 'pan' && this.lastPan) {
      event.preventDefault();
      this.panX += event.clientX - this.lastPan.x;
      this.panY += event.clientY - this.lastPan.y;
      this.lastPan = { x: event.clientX, y: event.clientY };
      this.render();
      return;
    }

    if (!this.activeStroke) return;
    event.preventDefault();
    const pt = this.toCanvasPoint(event);
    if (!pt) return;
    if (this.activeStroke.tool === 'pen' || this.activeStroke.tool === 'highlighter' || this.activeStroke.tool === 'eraser') {
      this.activeStroke.points.push(pt);
    } else {
      this.activeStroke.points = [this.activeStroke.points[0], pt];
    }
    this.render();
  }

  onPointerUp(event?: PointerEvent): void {
    if (event) {
      const canvas = this.canvasRef().nativeElement;
      try {
        if (typeof canvas.releasePointerCapture === 'function' && canvas.hasPointerCapture?.(event.pointerId)) {
          canvas.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore uncaptured pointer release errors.
      }
    }
    this.activePointerId = null;
    this.lastPan = null;
    if (!this.activeStroke) return;
    this.doc.strokes.push(this.activeStroke);
    this.activeStroke = null;
    this.syncCount();
    this.render();
    this.emitUpdate();
  }

  onPointerLeave(event: PointerEvent): void {
    const canvas = this.canvasRef().nativeElement;
    let captured = false;
    try {
      captured = Boolean(canvas.hasPointerCapture?.(event.pointerId));
    } catch {
      captured = false;
    }
    if (!captured && (this.activeStroke || this.lastPan)) {
      this.onPointerUp(event);
    }
  }

  undo(): void {
    const stack = this.undoStack();
    if (stack.length === 0) return;
    this.redoStack.update((r) => [...r, cloneDrawingDoc(this.doc)]);
    this.doc = stack[stack.length - 1];
    this.undoStack.set(stack.slice(0, -1));
    this.syncCount();
    this.render();
    this.emitUpdate();
  }

  redo(): void {
    const stack = this.redoStack();
    if (stack.length === 0) return;
    this.undoStack.update((u) => [...u, cloneDrawingDoc(this.doc)]);
    this.doc = stack[stack.length - 1];
    this.redoStack.set(stack.slice(0, -1));
    this.syncCount();
    this.render();
    this.emitUpdate();
  }

  clearAll(): void {
    this.pushHistory();
    this.doc = { version: 1, width: 880, height: 480, strokes: [], texts: [] };
    this.syncCount();
    this.render();
    this.emitUpdate();
  }

  zoomBy(delta: number): void {
    this.zoom.update((z) => Math.min(2.5, Math.max(0.5, Number((z + delta).toFixed(1)))));
    this.render();
  }

  exportPng(): void {
    const url = this.canvasRef().nativeElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `second-brain-sketch-${Date.now()}.png`;
    a.click();
  }

  private syncCount(): void {
    this.strokeCount.set(this.doc.strokes.length + this.doc.texts.length);
  }

  private pushHistory(): void {
    this.undoStack.update((u) => [...u.slice(-24), cloneDrawingDoc(this.doc)]);
    this.redoStack.set([]);
  }

  private toCanvasPoint(event: PointerEvent): DrawingPoint | null {
    const canvas = this.canvasRef().nativeElement;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const rawX = (event.clientX - rect.left) * scaleX;
    const rawY = (event.clientY - rect.top) * scaleY;
    return {
      x: (rawX - this.panX) / this.zoom(),
      y: (rawY - this.panY) / this.zoom(),
      pressure: event.pressure || 0.5
    };
  }

  private render(): void {
    const canvas = this.canvasRef().nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b0b0b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(this.panX, this.panY);
    ctx.scale(this.zoom(), this.zoom());

    // Subtle gold hairline grid backdrop
    ctx.strokeStyle = 'rgba(212,175,55,0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 880; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 480); ctx.stroke(); }
    for (let y = 0; y <= 480; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(880, y); ctx.stroke(); }

    const allStrokes = this.activeStroke ? [...this.doc.strokes, this.activeStroke] : this.doc.strokes;
    for (const stroke of allStrokes) {
      this.drawStroke(ctx, stroke);
    }

    for (const box of this.doc.texts) {
      ctx.fillStyle = box.color;
      ctx.font = `600 ${box.fontSize}px Inter, sans-serif`;
      ctx.fillText(box.text, box.x, box.y);
    }

    ctx.restore();
  }

  private drawStroke(ctx: CanvasRenderingContext2D, stroke: DrawingStroke): void {
    if (stroke.points.length === 0) return;
    ctx.save();
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = stroke.opacity ?? 1;

    const p0 = stroke.points[0];
    const pLast = stroke.points[stroke.points.length - 1];

    ctx.beginPath();
    if (stroke.tool === 'pen' || stroke.tool === 'highlighter' || stroke.tool === 'eraser') {
      ctx.moveTo(p0.x, p0.y);
      if (stroke.points.length === 1) {
        ctx.lineTo(p0.x + 0.5, p0.y + 0.5);
      } else {
        for (let i = 1; i < stroke.points.length; i++) {
          ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
        }
      }
      ctx.stroke();
    } else if (stroke.tool === 'line') {
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(pLast.x, pLast.y);
      ctx.stroke();
    } else if (stroke.tool === 'rect') {
      ctx.strokeRect(p0.x, p0.y, pLast.x - p0.x, pLast.y - p0.y);
    } else if (stroke.tool === 'circle') {
      const rx = Math.abs(pLast.x - p0.x) / 2;
      const ry = Math.abs(pLast.y - p0.y) / 2;
      const cx = (p0.x + pLast.x) / 2;
      const cy = (p0.y + pLast.y) / 2;
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (stroke.tool === 'arrow') {
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(pLast.x, pLast.y);
      ctx.stroke();
      const angle = Math.atan2(pLast.y - p0.y, pLast.x - p0.x);
      const head = 12;
      ctx.beginPath();
      ctx.moveTo(pLast.x, pLast.y);
      ctx.lineTo(pLast.x - head * Math.cos(angle - Math.PI / 6), pLast.y - head * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(pLast.x, pLast.y);
      ctx.lineTo(pLast.x - head * Math.cos(angle + Math.PI / 6), pLast.y - head * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    }
    ctx.restore();
  }

  private emitUpdate(): void {
    const thumbnail = this.canvasRef().nativeElement.toDataURL('image/png', 0.8);
    this.docChange.emit({ doc: cloneDrawingDoc(this.doc), thumbnail });
  }
}
