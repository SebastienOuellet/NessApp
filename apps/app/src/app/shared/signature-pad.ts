import { ChangeDetectionStrategy, Component, type ElementRef, model, viewChild } from '@angular/core';

/** Signature au doigt, au stylet ou à la souris ; `null` tant que rien n'est dessiné. */
@Component({
  selector: 'ness-signature-pad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <canvas
      #canvas
      width="800"
      height="240"
      role="img"
      aria-label="Signature"
      class="w-full cursor-crosshair touch-none rounded-lg border border-line bg-white"
      (pointerdown)="start($event)"
      (pointermove)="move($event)"
      (pointerup)="end()"
      (pointercancel)="end()"
    ></canvas>
  `,
})
export class SignaturePad {
  readonly signature = model<string | null>(null);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private drawing = false;

  clear(): void {
    this.context().clearRect(0, 0, 800, 240);
    this.signature.set(null);
  }

  protected start(event: PointerEvent): void {
    this.canvas().nativeElement.setPointerCapture(event.pointerId);
    this.drawing = true;
    const context = this.context();
    context.lineWidth = 4;
    context.lineCap = context.lineJoin = 'round';
    context.strokeStyle = '#2b3538';
    context.beginPath();
    context.moveTo(...this.point(event));
  }

  protected move(event: PointerEvent): void {
    if (!this.drawing) return;
    this.context().lineTo(...this.point(event));
    this.context().stroke();
  }

  protected end(): void {
    if (!this.drawing) return;
    this.drawing = false;
    // Un simple toucher n'est pas une signature : rien n'a été tracé.
    const pixels = this.context().getImageData(0, 0, 800, 240).data;
    this.signature.set(pixels.some((v) => v > 0) ? this.canvas().nativeElement.toDataURL('image/png') : null);
  }

  private context(): CanvasRenderingContext2D {
    return this.canvas().nativeElement.getContext('2d')!;
  }

  private point(event: PointerEvent): [number, number] {
    const box = this.canvas().nativeElement.getBoundingClientRect();
    return [((event.clientX - box.left) * 800) / box.width, ((event.clientY - box.top) * 240) / box.height];
  }
}
