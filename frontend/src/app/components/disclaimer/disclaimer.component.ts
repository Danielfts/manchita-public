import { Component, inject, signal, OnInit } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { Router } from '@angular/router';

type DisclaimerMode = 'qna' | 'game' | 'pro';

interface DisclaimerContent {
  title: string;
  intro: string;
  body: string;
}

@Component({
  selector: 'app-disclaimer',
  standalone: true,
  imports: [],
  templateUrl: './disclaimer.component.html',
  styleUrl: './disclaimer.component.scss',
})
export class DisclaimerComponent implements OnInit {
  activeModal = inject(NgbActiveModal);
  private router = inject(Router);
  
  mode = signal<DisclaimerMode>('qna');

  disclaimerContent: Record<DisclaimerMode, DisclaimerContent> = {
    qna: {
      title: '¡Bienvenido(a) a Manchita Responde!',
      intro: 'Manchita Responde',
      body: `Te damos la bienvenida a <strong>Manchita Responde</strong>, el asistente virtual del Instituto Departamental de Bellas Artes, creado para apoyar los procesos evaluativos y fomentar el cumplimiento de estándares educativos de calidad. Actualmente en fase Beta, tu retroalimentación será clave para mejorar la experiencia y resolver posibles errores.`,
    },
    game: {
      title: '¡Bienvenido(a) a Manchita Guía!',
      intro: 'Manchita Guía',
      body: `Te damos la bienvenida a <strong>Manchita Guía</strong>, el asistente virtual del Instituto Departamental de Bellas Artes, creado para apoyar los procesos educativos gamificados. Actualmente en fase Beta, tu retroalimentación será clave para mejorar la experiencia y resolver posibles errores. A través de esta herramienta podrás avanzar en historias educativas y ganar insignias.`,
    },
    pro: {
      title: '¡Bienvenido(a) a Manchita Explora!',
      intro: 'Manchita Explora',
      body: `Te damos la bienvenida a <strong>Manchita Explora</strong>, el asistente virtual del Instituto Departamental de Bellas Artes, creado para apoyar los procesos educativos gamificados avanzados. Actualmente en fase Beta, tu retroalimentación será clave para mejorar la experiencia y resolver posibles errores. A través de esta herramienta continuarás tu aventura educativa.`,
    },
  };

  get content(): DisclaimerContent {
    return this.disclaimerContent[this.mode()];
  }

  ngOnInit() {
    // Determine mode from the current router URL
    const url = this.router.url;
    
    let determinedMode: DisclaimerMode = 'qna';
    
    if (url.includes('/story/1')) {
      determinedMode = 'game';
    } else if (url.includes('/story/2')) {
      determinedMode = 'pro';
    } else if (url.includes('/home') || url === '/') {
      determinedMode = 'qna';
    }
    
    this.mode.set(determinedMode);
  }

  closeAndDontShow() {
    localStorage.setItem('dont-show-modal', 'true');
    this.activeModal.close();
  }
}
