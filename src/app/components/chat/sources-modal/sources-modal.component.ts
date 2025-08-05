import {
  Component,
  computed,
  Input,
  OnChanges,
  signal,
  SimpleChanges,
} from '@angular/core';
import { Interaction } from '../../../domain/chat-detail.dto';
import { JsonPipe } from '@angular/common';

interface SourceSection {
  label?: string;
  pageNumber?: number | string;
  from: number | string;
  to: number | string;
}

interface FormattedSource {
  filename: string;
  url: string;
  sections: SourceSection[];
}

@Component({
  selector: 'app-sources-modal',
  standalone: true,
  imports: [],
  templateUrl: './sources-modal.component.html',
  styleUrl: './sources-modal.component.scss',
})
export class SourcesModalComponent {
  public interaction = signal<Interaction | null>(null);
  formattedSources = computed(() => {
    const uniqueSources = new Map<string, FormattedSource>();
    const documents = this.interaction()!.artifact!;
    for (const doc of documents) {
      const metadata = doc.metadata;
      const { source, question } = metadata;
      const filename = source.split('/').pop() || source;
      const { lines, pageNumber } = metadata.loc || {
        lines: { from: 0, to: 0 },
      };
      const { from, to } = lines;
      if (uniqueSources.has(source)) {
        uniqueSources
          .get(source)
          ?.sections.push({ from, to, pageNumber, label: question });
      } else {
        uniqueSources.set(source, {
          filename,
          url: source,
          sections: [{ from, to, pageNumber, label: question }],
        });
      }
    }
    return [...uniqueSources.values()].sort((a, b) =>
      a.filename.localeCompare(b.filename)
    );
  });

  getFormattedSourceSection(section: SourceSection) {
    if (section.pageNumber && section.from && section.to) {
      return `Página: ${section.pageNumber} (${section.from}-${section.to})`;
    } else if (section.from && section.to) {
      return `Líneas ${section.from}-${section.to}`;
    } else if (section.label) {
      return section.label;
    }
    return '-';
  }
}
