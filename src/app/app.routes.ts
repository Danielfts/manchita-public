import { Routes } from '@angular/router';
import { LoginComponent } from './views/login/login.component';
import { MainViewComponent } from './views/main-view/main-view.component';
import { SelectAssistantComponent } from './views/select-assistant/select-assistant.component';
import { CreditsComponent } from './components/credits/credits.component';
import { ProfileComponent } from './components/profile/profile.component';
import { authGuard } from './guards/auth.guard';
import { loginGuard } from './guards/login.guard';

export const routes: Routes = [
  {
    path: 'login',
    component: LoginComponent,
    canActivate: [loginGuard],
  },
  {
    path: '',
    canActivateChild: [authGuard],
    children: [
      {
        path: 'credits',
        component: CreditsComponent,
      },
      { path: 'menu', component: SelectAssistantComponent },
      {
        path: 'home',
        component: MainViewComponent,
        children: [{ path: 'profile', component: ProfileComponent }],
      },
      {
        path: '',
        pathMatch: 'full',
        redirectTo: '/login',
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'login',
  },
];
