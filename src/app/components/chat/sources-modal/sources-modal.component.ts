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
  pageNumber: number | string;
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
export class SourcesModalComponent implements OnChanges {
  public interaction = signal<Interaction | null>(null);
  formattedSources = computed(() => {
    const uniqueSources = new Map<string, FormattedSource>();
    for (const doc of this.interaction()!.artifact!) {
      const source = doc.metadata['source'];
      const filename = source.split('/').pop() || source;
      const { lines, pageNumber } = doc.metadata['loc'];
      const { from, to } = lines;
      if (uniqueSources.has(source)) {
        uniqueSources.get(source)?.sections.push({ from, to, pageNumber });
      } else {
        uniqueSources.set(source, {
          filename,
          url: source,
          sections: [{ from, to, pageNumber }],
        });
      }
    }
    return [...uniqueSources.values()].sort((a, b) =>
      a.filename.localeCompare(b.filename)
    );
  });

  ngOnChanges(changes: SimpleChanges): void {
    console.debug(changes);
    // if (changes['interaction']) {
    // }
  }
}
