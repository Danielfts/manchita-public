import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { JwtHelperService } from '@auth0/angular-jwt';

export const loginGuard: CanActivateFn = (route, state) => {
  console.debug(route);
  const router = inject(Router);
  const jwtHelper = inject(JwtHelperService);
  const isAuthenticated = !jwtHelper.isTokenExpired();
  if (isAuthenticated) return router.createUrlTree(['/', 'home']);
  return true;
};
