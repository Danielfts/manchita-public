import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { JwtHelperService } from '@auth0/angular-jwt';
import { UserRole } from '../domain/user.dto';

/**
 * Restricts a route to the given roles.
 *
 * The role is read from the JWT rather than `AuthService.profile()` on
 * purpose: `AppComponent.ngOnInit` kicks off `requestProfile()` without
 * awaiting it, so on a hard refresh the profile signal is still null when
 * guards run, and a profile-based check would bounce a legitimate admin. The
 * token carries `role` in its payload (see the login payload in
 * `backend/src/auth/auth.service.ts`) and is the same source the backend
 * trusts for authorization.
 */
export function roleGuard(allowedRoles: UserRole[]): CanActivateFn {
  return () => {
    const jwtHelper = inject(JwtHelperService);
    const router = inject(Router);

    if (jwtHelper.isTokenExpired()) {
      return router.createUrlTree(['/', 'login']);
    }

    const token = jwtHelper.tokenGetter() as string | null;
    const payload = token
      ? (jwtHelper.decodeToken(token) as { role?: UserRole } | null)
      : null;
    const role = payload?.role;

    if (role && allowedRoles.includes(role)) return true;
    return router.createUrlTree(['/', 'menu']);
  };
}
