import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { JwtHelperService } from '@auth0/angular-jwt';

export const authGuard: CanActivateChildFn = (route, state) => {
  const url = route.url;
  console.debug(url);
  const path = url.at(-1)?.path ?? '';
  const pathIsLogin = path === 'login';
  const jwtHelper = inject(JwtHelperService);
  const router = inject(Router);
  const isAuthenticated = !jwtHelper.isTokenExpired();
  if (isAuthenticated) {
    if (pathIsLogin) return router.createUrlTree(['/', 'menu']);
    else return true;
  } else {
    if (pathIsLogin) return true;
    else return router.createUrlTree(['/', 'login']);
  }
};
