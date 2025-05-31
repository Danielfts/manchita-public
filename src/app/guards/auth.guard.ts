import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { JwtHelperService } from '@auth0/angular-jwt';

export const authGuard: CanActivateChildFn = (route, state) => {
  const path = route.url.at(-1)!.path;
  const pathIsLogin = path === 'login';
  console.debug(path);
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
