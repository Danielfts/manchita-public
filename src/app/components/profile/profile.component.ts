import { Component } from '@angular/core';
import { UserDto } from '../../domain';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent {
  userData: UserDto = {
    givenName: 'Juan',
    lastName: 'Pérez',
    email: 'juan.perez@example.com',
    program: 'Ingeniería de Sistemas',
    semester: '6',
    aiInteractions: 42,
    imageUrl: null,
    createdAt: new Date('2025-01-15T10:00:00Z'),
    updatedAt: new Date('2025-05-10T15:30:00Z'),
    medals: [
      {
        name: 'Medalla de Oro',
        dateAcquired: new Date('2025-01-10T08:00:00Z'),
        createdAt: new Date('2025-01-10T08:00:00Z'),
        updatedAt: new Date('2025-01-10T08:00:00Z'),
      },
      {
        name: 'Medalla de Plata',
        dateAcquired: new Date('2025-02-15T10:30:00Z'),
        createdAt: new Date('2025-02-15T10:30:00Z'),
        updatedAt: new Date('2025-02-15T10:30:00Z'),
      },
      {
        name: 'Medalla de Bronce',
        dateAcquired: new Date('2025-03-20T14:45:00Z'),
        createdAt: new Date('2025-03-20T14:45:00Z'),
        updatedAt: new Date('2025-03-20T14:45:00Z'),
      },
      {
        name: 'Medalla al Esfuerzo',
        dateAcquired: new Date('2025-04-05T09:15:00Z'),
        createdAt: new Date('2025-04-05T09:15:00Z'),
        updatedAt: new Date('2025-04-05T09:15:00Z'),
      },
      {
        name: 'Medalla de Participación',
        dateAcquired: new Date('2025-04-25T11:00:00Z'),
        createdAt: new Date('2025-04-25T11:00:00Z'),
        updatedAt: new Date('2025-04-25T11:00:00Z'),
      },
      {
        name: 'Medalla de Excelencia',
        dateAcquired: new Date('2025-05-01T13:20:00Z'),
        createdAt: new Date('2025-05-01T13:20:00Z'),
        updatedAt: new Date('2025-05-01T13:20:00Z'),
      },
      {
        name: 'Medalla de Innovación',
        dateAcquired: new Date('2025-05-08T16:40:00Z'),
        createdAt: new Date('2025-05-08T16:40:00Z'),
        updatedAt: new Date('2025-05-08T16:40:00Z'),
      },
      {
        name: 'Medalla de Trabajo en Equipo',
        dateAcquired: new Date('2025-05-10T18:00:00Z'),
        createdAt: new Date('2025-05-10T18:00:00Z'),
        updatedAt: new Date('2025-05-10T18:00:00Z'),
      },
    ],
  };
}
