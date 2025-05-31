import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { JwtHelperService } from '@auth0/angular-jwt';

export const authGuard: CanActivateChildFn = (route, state) => {
  console.debug(route);
  const jwtHelper = inject(JwtHelperService);
  const router = inject(Router);
  const isAuthenticated = !jwtHelper.isTokenExpired();
  if (isAuthenticated) return true;

  const loginUrl = router.createUrlTree(['/', 'login']);
  return loginUrl;
};
