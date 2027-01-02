import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Flat, lightweight SVG progress ring & donut chart primitive (zero heavy chart libraries).
 * Supports optional overdue crimson segment for dashboard goal/task overviews.
 */
@Component({
  selector: 'app-progress-ring',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ring-wrap" [style.width.px]="size()" [style.height.px]="size()">
      <svg [attr.width]="size()" [attr.height]="size()" [attr.viewBox]="'0 0 ' + size() + ' ' + size()">
        <circle
          class="ring-track"
          [attr.cx]="center()"
          [attr.cy]="center()"
          [attr.r]="radius()"
          [attr.stroke-width]="strokeWidth()"
        />
        @if (overduePct() > 0) {
          <circle
            class="ring-overdue"
            [attr.cx]="center()"
            [attr.cy]="center()"
            [attr.r]="radius()"
            [attr.stroke-width]="strokeWidth()"
            [attr.stroke-dasharray]="circumference()"
            [attr.stroke-dashoffset]="overdueOffset()"
            [attr.transform]="overdueTransform()"
          />
        }
        <circle
          class="ring-fill"
          [attr.cx]="center()"
          [attr.cy]="center()"
          [attr.r]="radius()"
          [attr.stroke-width]="strokeWidth()"
          [attr.stroke-dasharray]="circumference()"
          [attr.stroke-dashoffset]="dashOffset()"
          [attr.transform]="rotateTransform()"
        />
      </svg>
      @if (showLabel()) {
        <div class="ring-label">
          <strong class="tabular-nums" [style.fontSize.px]="labelSize()">{{ labelText() || (clampedPct() + '%') }}</strong>
          @if (subLabel()) {
            <span>{{ subLabel() }}</span>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .ring-wrap {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      circle {
        fill: none;
        stroke-linecap: round;
        transition: stroke-dashoffset 420ms cubic-bezier(0.16, 1, 0.3, 1);
      }

      .ring-track {
        stroke: var(--ring-track, rgba(247, 243, 233, 0.09));
      }

      .ring-fill {
        stroke: var(--gold-champagne);
      }

      .ring-overdue {
        stroke: var(--red);
      }

      .ring-label {
        position: absolute;
        top: 0;
        right: 0;
        bottom: 0;
        left: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        pointer-events: none;

        strong {
          font-weight: 700;
          letter-spacing: -0.02em;
          color: var(--text-primary);
          line-height: 1.05;
        }

        span {
          font-size: 0.65rem;
          color: var(--text-muted);
          margin-top: 2px;
        }
      }
    `
  ]
})
export class ProgressRingComponent {
  readonly percent = input<number>(0);
  readonly overduePercent = input<number>(0);
  readonly size = input<number>(52);
  readonly strokeWidth = input<number>(4.5);
  readonly showLabel = input<boolean>(true);
  readonly labelText = input<string>('');
  readonly subLabel = input<string>('');

  readonly center = computed(() => this.size() / 2);
  readonly radius = computed(() => (this.size() - this.strokeWidth()) / 2);
  readonly circumference = computed(() => 2 * Math.PI * this.radius());
  readonly clampedPct = computed(() => Math.max(0, Math.min(100, Math.round(this.percent()))));
  readonly overduePct = computed(() => Math.max(0, Math.min(100 - this.clampedPct(), Math.round(this.overduePercent()))));
  readonly dashOffset = computed(() => this.circumference() * (1 - this.clampedPct() / 100));
  readonly overdueOffset = computed(() => this.circumference() * (1 - this.overduePct() / 100));
  readonly rotateTransform = computed(() => `rotate(-90 ${this.center()} ${this.center()})`);
  readonly overdueTransform = computed(() => {
    const startAngle = -90 + (this.clampedPct() / 100) * 360;
    return `rotate(${startAngle} ${this.center()} ${this.center()})`;
  });
  readonly labelSize = computed(() => (this.size() >= 110 ? 24 : this.size() >= 68 ? 14 : 11));
}
