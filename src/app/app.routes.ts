import { Routes } from '@angular/router';
import { LoginComponent } from './views/login/login.component';
import { MainViewComponent } from './views/main-view/main-view.component';
import { SelectAssistantComponent } from './views/select-assistant/select-assistant.component';

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  {
    path: 'login',
    component: LoginComponent,
  },
  { path: 'menu', component: SelectAssistantComponent },
  { path: 'home', component: MainViewComponent },
];
