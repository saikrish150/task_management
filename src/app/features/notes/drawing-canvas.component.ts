import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { DrawingDocument, DrawingPoint, DrawingStroke, DrawingTextBox, DrawingTool } from '../../core/models/domain.model';
import { makeId } from '../../core/utils/date.util';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

const COLORS = ['#d4af37', '#f5d67b', '#c9a86a', '#f5f0e1', '#e11d2e', '#a8a29e', '#6b6660', '#141210'];
const SIZES = [2, 4, 8, 14];

/**
 * Lightweight HTML5 Canvas whiteboard supporting mouse, touch, and stylus input.
 * Persists vector strokes JSON and emits PNG thumbnails for the Notes gallery.
 */
@Component({
  selector: 'app-drawing-canvas',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="canvas-shell">
      <div class="canvas-toolbar">
        <div class="tool-group">
          @for (t of tools; track t.id) {
            <button
              type="button"
              class="tool-btn"
              [class.tool-btn--active]="tool() === t.id"
              [title]="t.label"
              (click)="tool.set(t.id)"
            >
              <app-icon [name]="t.icon" [size]="15" />
            </button>
          }
        </div>

        <div class="tool-group">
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

        <div class="tool-group">
          @for (s of sizes; track s) {
            <button
              type="button"
              class="tool-btn size-btn"
              [class.tool-btn--active]="strokeSize() === s"
              (click)="strokeSize.set(s)"
            >
              {{ s }}
            </button>
          }
        </div>

        <div class="tool-group">
          <button type="button" class="tool-btn" title="Undo" [disabled]="undoStack().length === 0" (click)="undo()">
            <app-icon name="undo" [size]="15" />
          </button>
          <button type="button" class="tool-btn" title="Redo" [disabled]="redoStack().length === 0" (click)="redo()">
            <app-icon name="redo" [size]="15" />
          </button>
          <button type="button" class="tool-btn" title="Zoom out" (click)="zoomBy(-0.2)">
            <app-icon name="zoom-out" [size]="15" />
          </button>
          <span class="zoom-label tabular-nums">{{ Math.round(zoom() * 100) }}%</span>
          <button type="button" class="tool-btn" title="Zoom in" (click)="zoomBy(0.2)">
            <app-icon name="zoom-in" [size]="15" />
          </button>
          <button type="button" class="tool-btn" title="Clear canvas" (click)="clearAll()">
            <app-icon name="trash" [size]="15" />
          </button>
          <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="exportPng()">
            <app-icon name="download" [size]="14" />
            <span>PNG</span>
          </button>
        </div>
      </div>

      <div class="canvas-viewport">
        <canvas
          #canvasEl
          width="880"
          height="480"
          class="draw-canvas"
          (pointerdown)="onPointerDown($event)"
          (pointermove)="onPointerMove($event)"
          (pointerup)="onPointerUp()"
          (pointercancel)="onPointerUp()"
        ></canvas>
      </div>
    </div>
  `,
  styles: [
    `
      .canvas-shell { display: flex; flex-direction: column; gap: var(--space-2); }
      .canvas-toolbar { display: flex; flex-wrap: wrap; gap: 8px; padding: 8px; border-radius: var(--radius-sm); background: var(--bg-subtle); border: 1px solid var(--border-subtle); align-items: center; }
      .tool-group { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; }
      .tool-btn { width: 30px; height: 30px; border-radius: 6px; border: 1px solid transparent; display: inline-flex; align-items: center; justify-content: center; color: var(--text-secondary); }
      .tool-btn:hover { background: var(--bg-hover); color: var(--text-primary); }
      .tool-btn--active { background: var(--accent-soft); border-color: var(--accent-border); color: var(--accent-text); }
      .tool-btn:disabled { opacity: 0.35; }
      .size-btn { font-size: 0.7rem; font-weight: 600; }
      .swatch { width: 20px; height: 20px; border-radius: 999px; border: 2px solid var(--border-default); }
      .swatch--active { border-color: var(--accent); transform: scale(1.15); }
      .zoom-label { font-size: 0.75rem; min-width: 38px; text-align: center; color: var(--text-secondary); }
      .canvas-viewport { overflow: hidden; border-radius: var(--radius-md); border: 1px solid var(--border-default); background: #0b0b0b; touch-action: none; display: flex; justify-content: center; }
      .draw-canvas { width: auto; max-width: 100%; height: auto; max-height: min(44vh, 380px); display: block; touch-action: none; cursor: crosshair; }
    `
  ]
})
export class DrawingCanvasComponent implements AfterViewInit {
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

  private panX = 0;
  private panY = 0;
  private lastPan: DrawingPoint | null = null;

  private doc: DrawingDocument = { version: 1, width: 880, height: 480, strokes: [], texts: [] };
  private activeStroke: DrawingStroke | null = null;
  readonly undoStack = signal<DrawingDocument[]>([]);
  readonly redoStack = signal<DrawingDocument[]>([]);
  private initialized = false;

  constructor() {
    effect(() => {
      const incoming = this.initialDoc();
      if (incoming && this.initialized) {
        this.doc = structuredClone(incoming);
        this.render();
      }
    });
  }

  ngAfterViewInit(): void {
    const incoming = this.initialDoc();
    if (incoming) {
      this.doc = structuredClone(incoming);
    }
    this.initialized = true;
    this.render();
  }

  onPointerDown(event: PointerEvent): void {
    const canvas = this.canvasRef().nativeElement;
    canvas.setPointerCapture(event.pointerId);
    const pt = this.toCanvasPoint(event);
    const activeTool = this.tool();

    if (activeTool === 'pan') {
      this.lastPan = { x: event.clientX, y: event.clientY };
      return;
    }

    if (activeTool === 'text') {
      const text = window.prompt('Enter canvas label:');
      if (text?.trim()) {
        this.pushHistory();
        const box: DrawingTextBox = {
          id: makeId(),
          x: pt.x,
          y: pt.y,
          text: text.trim(),
          color: this.color(),
          fontSize: 18
        };
        this.doc.texts.push(box);
        this.render();
        this.emitUpdate();
      }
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
  }

  onPointerMove(event: PointerEvent): void {
    if (this.tool() === 'pan' && this.lastPan) {
      this.panX += event.clientX - this.lastPan.x;
      this.panY += event.clientY - this.lastPan.y;
      this.lastPan = { x: event.clientX, y: event.clientY };
      this.render();
      return;
    }

    if (!this.activeStroke) return;
    const pt = this.toCanvasPoint(event);
    if (this.activeStroke.tool === 'pen' || this.activeStroke.tool === 'highlighter' || this.activeStroke.tool === 'eraser') {
      this.activeStroke.points.push(pt);
    } else {
      this.activeStroke.points = [this.activeStroke.points[0], pt];
    }
    this.render();
  }

  onPointerUp(): void {
    this.lastPan = null;
    if (!this.activeStroke) return;
    this.doc.strokes.push(this.activeStroke);
    this.activeStroke = null;
    this.render();
    this.emitUpdate();
  }

  undo(): void {
    const stack = this.undoStack();
    if (stack.length === 0) return;
    this.redoStack.update((r) => [...r, structuredClone(this.doc)]);
    this.doc = stack[stack.length - 1];
    this.undoStack.set(stack.slice(0, -1));
    this.render();
    this.emitUpdate();
  }

  redo(): void {
    const stack = this.redoStack();
    if (stack.length === 0) return;
    this.undoStack.update((u) => [...u, structuredClone(this.doc)]);
    this.doc = stack[stack.length - 1];
    this.redoStack.set(stack.slice(0, -1));
    this.render();
    this.emitUpdate();
  }

  clearAll(): void {
    this.pushHistory();
    this.doc = { version: 1, width: 880, height: 480, strokes: [], texts: [] };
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

  private pushHistory(): void {
    this.undoStack.update((u) => [...u.slice(-24), structuredClone(this.doc)]);
    this.redoStack.set([]);
  }

  private toCanvasPoint(event: PointerEvent): DrawingPoint {
    const canvas = this.canvasRef().nativeElement;
    const rect = canvas.getBoundingClientRect();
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
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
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
    this.docChange.emit({ doc: structuredClone(this.doc), thumbnail });
  }
}
