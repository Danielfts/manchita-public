import {
  AfterViewInit,
  Component,
  ElementRef,
  inject,
  signal,
  ViewChild,
} from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import mermaid from 'mermaid';

@Component({
  selector: 'app-graph-modal',
  standalone: true,
  templateUrl: './graph-modal.component.html',
  styleUrl: './graph-modal.component.scss',
})
export class GraphModalComponent implements AfterViewInit {
  readonly activeModal = inject(NgbActiveModal);

  @ViewChild('mermaidContainer') mermaidContainer!: ElementRef<HTMLDivElement>;

  mermaidCode = signal('');
  loading = signal(true);
  error = signal<string | null>(null);

  setMermaidCode(code: string) {
    this.mermaidCode.set(code);
  }

  async ngAfterViewInit() {
    const code = this.mermaidCode();
    if (!code) {
      this.error.set('No graph data available.');
      this.loading.set(false);
      return;
    }
    try {
      mermaid.initialize({
        startOnLoad: false,
        theme: 'default',
        securityLevel: 'loose',
        // Keeps a failed parse from leaving Mermaid's own "Syntax error" SVG
        // orphaned in <body>; the raw markup fallback below covers the user.
        suppressErrorRendering: true,
      });
      const { svg } = await mermaid.render('chapter-graph', code);
      this.mermaidContainer.nativeElement.innerHTML = svg;
    } catch (e) {
      console.error('Mermaid render error:', e);
      this.error.set('Could not render graph. Showing raw markup instead.');
    } finally {
      this.loading.set(false);
    }
  }
}
